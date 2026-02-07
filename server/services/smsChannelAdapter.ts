import type { ChannelAdapter, InboundMessage, OutboundMessage } from "./conversationHandler";
import { sendSMS } from "./twilioClient";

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

export const smsAdapter: ChannelAdapter = {
  channel: "SMS",

  normalizeInbound(rawPayload: unknown): InboundMessage {
    const body = rawPayload as TwilioInboundBody;
    const fromNumber = body.From;
    const messageBody = body.Body || "";

    const mediaUrls: string[] = [];
    const numMedia = parseInt(body.NumMedia || "0", 10);
    for (let i = 0; i < numMedia; i++) {
      const mediaUrl = body[`MediaUrl${i}` as keyof TwilioInboundBody] as string;
      if (mediaUrl) mediaUrls.push(mediaUrl);
    }

    return {
      channel: "SMS",
      senderIdentifier: fromNumber,
      content: messageBody,
      mediaUrls: mediaUrls.length > 0 ? mediaUrls : undefined,
      metadata: {
        messageSid: body.MessageSid,
        accountSid: body.AccountSid,
        toNumber: body.To,
      },
    };
  },

  async sendOutbound(message: OutboundMessage): Promise<void> {
    try {
      const sid = await sendSMS(message.recipientIdentifier, message.content);
      console.log(`[SMSAdapter] Sent response to ${message.recipientIdentifier}, SID: ${sid}`);
    } catch (error) {
      console.error(`[SMSAdapter] Failed to send response to ${message.recipientIdentifier}:`, error);
    }
  },
};
