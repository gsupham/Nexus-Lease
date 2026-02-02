import type { Express, Request, Response } from "express";
import twilio from "twilio";
import { storage } from "../storage";
import { sendSMS, getTwilioAuthToken } from "../services/twilioClient";
import { generateAIResponse, getConversationContext } from "../services/aiCoordinator";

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
  app.post("/api/sms/inbound", async (req: Request, res: Response) => {
    try {
      const twilioSignature = req.headers["x-twilio-signature"] as string;
      
      if (!twilioSignature) {
        console.warn("Missing Twilio signature");
        return res.status(403).json({ error: "Missing signature" });
      }

      let isValid = true;
      try {
        const { authToken } = await getTwilioAuthToken();
        const protocol = req.headers["x-forwarded-proto"] || req.protocol;
        const host = req.headers.host;
        const url = `${protocol}://${host}${req.originalUrl}`;
        
        isValid = twilio.validateRequest(authToken, twilioSignature, url, req.body);
      } catch (validationError) {
        console.warn("Twilio validation error (proceeding anyway for dev):", validationError);
      }

      if (!isValid && process.env.NODE_ENV === "production") {
        console.warn("Invalid Twilio signature");
        return res.status(403).json({ error: "Invalid signature" });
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
      
      if (!conversation) {
        conversation = await storage.createOrUpdateLeadConversation({
          prospectId: fromNumber,
          prospectPhone: fromNumber,
          source: "SMS",
          currentState: "INQUIRY",
          lastMessage: messageBody,
        });
        console.log(`[SMS] Created new conversation for ${fromNumber}`);
      }

      await storage.createMessage({
        conversationId: conversation.id,
        direction: "INBOUND",
        content: messageBody,
        senderType: "PROSPECT",
        mediaUrls: mediaUrls.length > 0 ? mediaUrls : undefined,
        twilioMessageSid: messageSid,
      });

      const context = await getConversationContext(fromNumber);
      
      if (context) {
        context.messageHistory.push({ role: "user", content: messageBody });
        
        const aiResponse = await generateAIResponse(context);

        await storage.createMessage({
          conversationId: conversation.id,
          direction: "OUTBOUND",
          content: aiResponse,
          senderType: "AI",
        });

        try {
          const outboundSid = await sendSMS(fromNumber, aiResponse);
          console.log(`[SMS] Sent response to ${fromNumber}, SID: ${outboundSid}`);
        } catch (smsError) {
          console.error(`[SMS] Failed to send response to ${fromNumber}:`, smsError);
        }
      }

      res.set("Content-Type", "text/xml");
      res.send("<Response></Response>");

    } catch (error) {
      console.error("[SMS Inbound] Error processing message:", error);
      res.set("Content-Type", "text/xml");
      res.send("<Response></Response>");
    }
  });

  app.get("/api/sms/status", async (req: Request, res: Response) => {
    try {
      const { authToken, accountSid } = await getTwilioAuthToken();
      res.json({ 
        connected: !!authToken && !!accountSid,
        message: "Twilio integration is configured" 
      });
    } catch (error) {
      res.json({ 
        connected: false, 
        message: "Twilio integration not configured" 
      });
    }
  });
}
