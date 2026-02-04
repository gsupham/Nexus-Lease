import type { Express, Request, Response } from "express";
import twilio from "twilio";
import { storage } from "../storage";
import { sendSMS, getTwilioAuthToken } from "../services/twilioClient";
import { generateAIResponse } from "../services/aiCoordinator";
import { sendSuccess, sendError, asyncHandler } from "../lib/apiHelpers";
import { DEFAULT_TENANT_ID } from "../services/mockDataService";

const ALLOW_DEV_BYPASS = process.env.TWILIO_BYPASS_VALIDATION === "true";

interface TwilioInboundBody {
  MessageSid: string;
  AccountSid: string;
  From: string;
  To: string;
  Body: string;
  NumMedia?: string;
  MediaUrl0?: string;
  MediaUrl1?: string;
  MediaUrl2?: string;
  MediaContentType0?: string;
}

export function registerSmsRoutes(app: Express): void {
  // NOTE: SMS inbound is a Twilio webhook that must return TwiML (XML), not JSON.
  // This endpoint intentionally doesn't use asyncHandler/sendError pattern.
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

      const body = req.body as TwilioInboundBody;
      const fromNumber = body.From;
      const messageBody = body.Body || "";
      const messageSid = body.MessageSid;

      const mediaUrls: string[] = [];
      const numMedia = parseInt(body.NumMedia || "0", 10);
      for (let i = 0; i < numMedia; i++) {
        const mediaUrl = body[`MediaUrl${i}` as keyof TwilioInboundBody] as string;
        if (mediaUrl) mediaUrls.push(mediaUrl);
      }

      console.log(`[SMS Inbound] From: ${fromNumber}, Message: ${messageBody}, Media: ${numMedia}`);

      let conversation = await storage.getLeadConversation(fromNumber);
      
      const tenantId = conversation?.tenantId || DEFAULT_TENANT_ID;
      
      if (!conversation) {
        conversation = await storage.createOrUpdateLeadConversation({
          tenantId,
          prospectId: fromNumber,
          prospectPhone: fromNumber,
          source: "SMS",
          currentState: "INQUIRY",
          lastMessage: messageBody,
        });
        console.log(`[SMS] Created new conversation for ${fromNumber}`);
      }

      await storage.createMessage({
        tenantId,
        conversationId: conversation.id,
        direction: "INBOUND",
        content: messageBody,
        senderType: "PROSPECT",
        mediaUrls: mediaUrls.length > 0 ? mediaUrls : undefined,
        twilioMessageSid: messageSid,
      });

      await storage.createOrUpdateLeadConversation({
        tenantId,
        prospectId: fromNumber,
        prospectPhone: fromNumber,
        source: "SMS",
        currentState: conversation.currentState,
        lastMessage: messageBody,
      });

      const existingMessages = await storage.getMessagesForConversation(tenantId, conversation.id);
      const messageHistory = existingMessages.map(m => ({
        role: (m.direction === "INBOUND" ? "user" : "assistant") as "user" | "assistant",
        content: m.content,
      }));

      const context = {
        conversationId: conversation.id,
        prospectName: conversation.prospectName,
        prospectPhone: conversation.prospectPhone,
        currentState: conversation.currentState,
        messageHistory,
      };
      
      const aiResponse = await generateAIResponse(context);

      await storage.createMessage({
        tenantId,
        conversationId: conversation.id,
        direction: "OUTBOUND",
        content: aiResponse,
        senderType: "AI",
      });

      await storage.createOrUpdateLeadConversation({
        tenantId,
        prospectId: fromNumber,
        prospectPhone: fromNumber,
        source: "SMS",
        currentState: conversation.currentState,
        lastMessage: aiResponse,
      });

      try {
        const outboundSid = await sendSMS(fromNumber, aiResponse);
        console.log(`[SMS] Sent response to ${fromNumber}, SID: ${outboundSid}`);
      } catch (smsError) {
        console.error(`[SMS] Failed to send response to ${fromNumber}:`, smsError);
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
