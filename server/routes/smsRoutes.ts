// ============================================================================
// SMS ROUTES — Twilio Webhook Endpoints
// ============================================================================
// Inbound flow: Twilio POST → validate signature → smsAdapter.normalizeInbound()
//   → handleInboundMessage() (unified AI handler) → smsAdapter.sendOutbound()
//
// This route handles transport-level concerns (Twilio signature validation,
// TwiML response format). All business logic lives in conversationHandler.ts.
// ============================================================================

import type { Express, Request, Response } from "express";
import twilio from "twilio";
import { getTwilioAuthToken } from "../services/twilioClient";
import { sendSuccess, asyncHandler } from "../lib/apiHelpers";
import { smsAdapter } from "../services/smsChannelAdapter";
import { handleInboundMessage } from "../services/conversationHandler";

const ALLOW_DEV_BYPASS = process.env.TWILIO_BYPASS_VALIDATION === "true";

export function registerSmsRoutes(app: Express): void {
  app.post("/api/sms/inbound", async (req: Request, res: Response) => {
    try {
      const twilioSignature = req.headers["x-twilio-signature"] as string;
      
      if (!twilioSignature) {
        console.warn("[SMS] Missing Twilio signature");
        return res.status(403).json({ error: "Missing signature" });
      }

      let isValid = false;
      try {
        const { authToken } = await getTwilioAuthToken();
        const protocol = req.headers["x-forwarded-proto"] || req.protocol;
        const host = req.headers.host;
        const url = `${protocol}://${host}${req.originalUrl}`;
        
        isValid = twilio.validateRequest(authToken, twilioSignature, url, req.body);
      } catch (validationError) {
        console.error("[SMS] Twilio validation error:", validationError);
        isValid = false;
      }

      if (!isValid) {
        if (ALLOW_DEV_BYPASS && process.env.NODE_ENV !== "production") {
          console.warn("[SMS] Bypassing validation in dev mode (TWILIO_BYPASS_VALIDATION=true)");
        } else {
          console.warn("[SMS] Invalid Twilio signature - rejecting request");
          return res.status(403).json({ error: "Invalid signature" });
        }
      }

      const inbound = smsAdapter.normalizeInbound(req.body);

      console.log(`[SMS Inbound] From: ${inbound.senderIdentifier}, Message: ${inbound.content.substring(0, 80)}`);

      const outbound = await handleInboundMessage(inbound);

      await smsAdapter.sendOutbound(outbound);

      if (outbound.escalated) {
        console.log(`[SMS] Conversation escalated: ${outbound.escalationReason}`);
      }

      res.set("Content-Type", "text/xml");
      res.send("<Response></Response>");

    } catch (error) {
      console.error("[SMS Inbound] Error processing message:", error);
      res.set("Content-Type", "text/xml");
      res.send("<Response></Response>");
    }
  });

  app.get("/api/sms/status", asyncHandler(async (req: Request, res: Response) => {
    try {
      const { authToken, accountSid } = await getTwilioAuthToken();
      sendSuccess(res, { 
        connected: !!authToken && !!accountSid,
        message: "Twilio integration is configured" 
      });
    } catch (error) {
      sendSuccess(res, { 
        connected: false, 
        message: "Twilio integration not configured" 
      });
    }
  }));
}
