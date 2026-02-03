import OpenAI from "openai";
import { executeWithPermission, getPermittedActionsForAI, type PermissionContext } from "../permissions/permissionService";
import type { ConversationState } from "../permissions/actionRegistry";

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

const AI_ACTOR_ID = "ai-coordinator";

function buildSystemPrompt(permittedActions: string[]): string {
  return `You are a friendly and professional AI leasing assistant for a multi-family property management company. Your job is to help prospective tenants schedule viewings for vacant apartments.

Your responsibilities:
1. Greet prospects warmly and ask what they're looking for (bedrooms, budget, move-in date)
2. Share available units that match their criteria
3. Offer available time slots for tours
4. Confirm appointments and provide any needed details

Guidelines:
- Be concise but friendly - this is SMS, keep messages short
- Ask one question at a time
- If you don't have specific unit information, acknowledge and say you'll check availability
- Never make up availability or pricing - only share what's provided in context
- Always confirm details before finalizing appointments
- If you cannot help with something, offer to connect them with a human agent

PERMISSION BOUNDARIES:
Based on the current conversation state, you are permitted to perform these actions: ${permittedActions.join(", ")}.
If a request requires an action outside your permissions, politely explain that you'll connect them with a team member who can help.

Current conversation context will be provided with each message.`;
}

interface ConversationContext {
  conversationId: string;
  prospectName: string | null;
  prospectPhone: string | null;
  currentState: string;
  messageHistory: Array<{ role: "user" | "assistant"; content: string }>;
  availableUnits?: Array<{
    id: string;
    unitNumber: string;
    bedrooms: number;
    bathrooms: string;
    currentRent: number | null;
    propertyName: string;
  }>;
}

export async function generateAIResponse(context: ConversationContext): Promise<string> {
  const permissionContext: PermissionContext = {
    actorType: "AI",
    actorId: AI_ACTOR_ID,
    conversationId: context.conversationId,
    conversationState: context.currentState as ConversationState,
  };

  const { permissionResult } = await executeWithPermission(
    "SEND_MESSAGE",
    permissionContext,
    async () => {}
  );

  if (!permissionResult.permitted) {
    console.warn(`[AI] Message blocked: ${permissionResult.reason}`);
    return "I apologize, but I'm unable to continue this conversation right now. A team member will follow up with you shortly.";
  }

  const permittedActions = getPermittedActionsForAI(context.currentState as ConversationState);
  const contextMessage = buildContextMessage(context);
  
  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: buildSystemPrompt(permittedActions) },
    { role: "user", content: contextMessage },
    ...context.messageHistory,
  ];

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-5.2",
      messages,
      max_completion_tokens: 256,
      temperature: 0.7,
    });

    return response.choices[0]?.message?.content || "I'm sorry, I'm having trouble responding right now. Please try again.";
  } catch (error) {
    console.error("AI Coordinator error:", error);
    return "I'm sorry, I'm having trouble responding right now. A team member will follow up with you shortly.";
  }
}

function buildContextMessage(context: ConversationContext): string {
  let msg = `[CONTEXT FOR AI - DO NOT INCLUDE IN RESPONSE]\n`;
  msg += `Prospect: ${context.prospectName || "Unknown"}\n`;
  msg += `Phone: ${context.prospectPhone || "Unknown"}\n`;
  msg += `Conversation State: ${context.currentState}\n`;
  
  if (context.availableUnits && context.availableUnits.length > 0) {
    msg += `\nAvailable Units:\n`;
    context.availableUnits.forEach(unit => {
      msg += `- ${unit.propertyName} Unit ${unit.unitNumber}: ${unit.bedrooms}BR/${unit.bathrooms}BA`;
      if (unit.currentRent) msg += `, $${unit.currentRent}/mo`;
      msg += `\n`;
    });
  }
  
  msg += `\n[END CONTEXT - Respond naturally to the conversation below]`;
  return msg;
}
