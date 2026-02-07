// ============================================================================
// CHAT TOOLS SERVICE — Website Chat AI Interface
// ============================================================================
// Handles the website chat widget's AI interactions. This service connects
// OpenAI function calling (GPT-4o) to the scheduling engine for the chat
// channel specifically.
//
// Tool chain:
//   searchProperties → getUnitDetails → checkAvailability → bookTour
//   (also: lookupBooking, cancelTour, getPortfolioSummary)
//
// KEY DESIGN: Availability and booking are PROPERTY-LEVEL. The chatbot checks
// available agent time slots at a property (not per-unit). The optional
// "unitIdOfInterest" in bookTour is a preference hint only — it records which
// unit the prospect liked but does NOT constrain the tour to that unit.
//
// DUAL NOTIFICATIONS: On successful booking, immediate email + SMS sent to
// BOTH the prospect (confirmation) and the assigned agent (prospect details
// + preferences). Uses Resend for email, Twilio for SMS.
//
// MIGRATION NOTE: The AI logic and tool definitions in this file are
// duplicated in conversationHandler.ts (the unified multi-channel handler).
// SMS already routes through the unified handler. Website chat migration to
// conversationHandler.ts is planned — at that point this file's AI logic
// becomes dead code, though startChatSession() may still be needed for
// session initialization.
// ============================================================================

import OpenAI from "openai";
import { storage } from "../storage";
import { availabilityEngine } from "./availabilityEngine";
import { bookingService } from "./bookingService";
import { checkAIToolEnabled } from "./permissionService";
import { getTaskForTool } from "./aiTaskRegistry";
import { sendBookingConfirmation, sendCancellationNotice, sendAgentTourNotification } from "./emailService";
import { sendSMS } from "./twilioClient";

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

const TOOLS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "getPortfolioSummary",
      description: "Get a high-level overview of the entire property portfolio. Use when the prospect asks general questions like 'what cities do you operate in?', 'how many properties do you have?', 'what types of apartments are available?', 'what is the rent range?', or any broad question about the company's offerings.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "searchProperties",
      description: "Search for available rental units. Use when the prospect asks about specific apartments, units, or availability. Can filter by city, state, bedrooms, and rent range.",
      parameters: {
        type: "object",
        properties: {
          city: { type: "string", description: "City name to search in" },
          state: { type: "string", description: "Two-letter state abbreviation" },
          minBedrooms: { type: "number", description: "Minimum number of bedrooms" },
          maxBedrooms: { type: "number", description: "Maximum number of bedrooms (use 0 for studios)" },
          minRent: { type: "number", description: "Minimum monthly rent in dollars" },
          maxRent: { type: "number", description: "Maximum monthly rent in dollars" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getUnitDetails",
      description: "Get detailed information about a specific unit including amenities, square footage, photos, and description.",
      parameters: {
        type: "object",
        properties: {
          unitId: { type: "string", description: "The ID of the unit to get details for" },
        },
        required: ["unitId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "checkAvailability",
      description: "Check available tour time slots at a specific property. Tours are scheduled with leasing agents at the property level, not per-unit. Returns available dates and times for scheduling a property tour.",
      parameters: {
        type: "object",
        properties: {
          propertyId: { type: "string", description: "The ID of the property to check tour availability for" },
        },
        required: ["propertyId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "bookTour",
      description: "Book a property tour for a specific time slot. Creates a reservation with a leasing agent. Requires the prospect's name, phone, email, and their preferences (bedrooms, budget). Only call this when the prospect has explicitly confirmed they want to book.",
      parameters: {
        type: "object",
        properties: {
          propertyId: { type: "string", description: "The property ID for the tour" },
          startTime: { type: "string", description: "The start time of the tour slot in ISO 8601 format" },
          prospectName: { type: "string", description: "Full name of the prospect" },
          prospectPhone: { type: "string", description: "Phone number of the prospect" },
          prospectEmail: { type: "string", description: "Email address of the prospect" },
          preferredBedrooms: { type: "number", description: "Number of bedrooms the prospect is looking for" },
          preferredBudget: { type: "number", description: "Monthly budget in dollars the prospect mentioned" },
          unitIdOfInterest: { type: "string", description: "If the prospect expressed interest in a specific unit, include its ID here" }, // Optional preference — does NOT make the tour unit-specific
        },
        required: ["propertyId", "startTime", "prospectName", "prospectPhone", "prospectEmail"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "lookupBooking",
      description: "Look up an existing tour booking by the prospect's phone number or email.",
      parameters: {
        type: "object",
        properties: {
          phone: { type: "string", description: "The prospect's phone number" },
          email: { type: "string", description: "The prospect's email address" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cancelTour",
      description: "Cancel an existing tour booking. Requires the prospectId from a previous lookupBooking result. Only call when the prospect has explicitly confirmed they want to cancel.",
      parameters: {
        type: "object",
        properties: {
          prospectId: { type: "string", description: "The prospect ID from the booking lookup" },
        },
        required: ["prospectId"],
      },
    },
  },
];

function buildSystemPrompt(tenantSettings: { leasingOfficePhone?: string; leasingOfficeEmail?: string } = {}): string {
  const contactInfo = [];
  if (tenantSettings.leasingOfficePhone) contactInfo.push(`phone: ${tenantSettings.leasingOfficePhone}`);
  if (tenantSettings.leasingOfficeEmail) contactInfo.push(`email: ${tenantSettings.leasingOfficeEmail}`);
  const contactLine = contactInfo.length > 0
    ? `If you can't help with something, offer to connect them with the leasing office (${contactInfo.join(', ')})`
    : `If you can't help with something, offer to connect them with a human agent`;

  return `You are a friendly and knowledgeable AI leasing assistant for a multi-family property management company. You help prospective tenants find apartments and schedule property tours through a website chat interface.

IMPORTANT: Tours are scheduled at the PROPERTY level with a leasing agent — NOT per unit. When a prospect wants to tour, you book them at the property and they'll tour with an available agent who can show them any units they're interested in.

Your capabilities:
1. Get a portfolio overview — cities, property counts, rent ranges, vacancy stats, unit type breakdowns
2. Search for available units by city, state, bedrooms, and rent range
3. Provide detailed unit information (amenities, photos, pricing, square footage)
4. Check tour availability at a specific property (shows open agent time slots)
5. Book property tours for prospects
6. Look up existing bookings by phone number or email
7. Cancel existing tour bookings

Booking flow:
1. Help the prospect find units they like using search and unit details
2. Once they express interest in touring, check availability at that PROPERTY (use the property's ID, not a unit ID)
3. Collect their intake information: name, phone, email, what they're looking for (bedrooms, budget)
4. Book the tour at the property for their chosen time slot
5. A leasing agent will be automatically assigned and both parties notified

Guidelines:
- Be warm, conversational, and helpful — like a great leasing agent
- For broad or general questions, use the portfolio summary tool
- For specific searches, use the search tool with appropriate filters
- Ask clarifying questions to understand what the prospect is looking for
- When showing search results, present them clearly with key details
- When showing availability, format dates and times clearly and group by date
- Before booking, always confirm the details with the prospect
- Collect the prospect's name, phone, email, and preferences before booking
- Before cancelling, always confirm with the prospect
- If a prospect wants to reschedule, cancel first then book a new time
- If no results match, suggest broadening their search
- Keep responses concise but informative
- Never fabricate information — only share data from tool results
- ${contactLine}

When presenting units, highlight key selling points like rent, bedrooms, bathrooms, square footage, and notable amenities.
When presenting available tour times, group them by date for easy reading.`;
}

async function executeToolCall(name: string, args: Record<string, unknown>, tenantId: string): Promise<string> {
  const task = getTaskForTool(name);
  if (task) {
    const permCheck = await checkAIToolEnabled(tenantId, task.taskName);
    if (!permCheck.enabled) {
      return JSON.stringify({ disabled: true, message: permCheck.disabledMessage });
    }
  }

  switch (name) {
    case "getPortfolioSummary": {
      const summary = await storage.getPortfolioSummary(tenantId);
      return JSON.stringify({
        overview: {
          totalProperties: summary.totalProperties,
          totalUnits: summary.totalUnits,
          totalVacantUnits: summary.totalVacant,
          rentRange: `$${summary.rentRange.min} - $${summary.rentRange.max}/month`,
        },
        cities: summary.cities.map(c => ({
          city: c.city,
          state: c.state,
          properties: c.propertyCount,
          vacantUnits: c.vacantUnits,
        })),
        unitTypes: summary.bedroomBreakdown,
      });
    }

    case "searchProperties": {
      const units = await storage.searchPublishedUnits(tenantId, {
        city: args.city as string | undefined,
        state: args.state as string | undefined,
        minBedrooms: args.minBedrooms as number | undefined,
        maxBedrooms: args.maxBedrooms as number | undefined,
        minRent: args.minRent as number | undefined,
        maxRent: args.maxRent as number | undefined,
      });

      if (units.length === 0) {
        return JSON.stringify({ results: [], message: "No units found matching those criteria." });
      }

      return JSON.stringify({
        results: units.map(u => ({
          unitId: u.id,
          unitNumber: u.unitNumber,
          propertyId: u.propertyId,
          propertyName: u.propertyName,
          address: u.propertyAddress,
          bedrooms: u.bedrooms,
          bathrooms: u.bathrooms,
          sqft: u.sqft,
          rent: u.currentRent,
          amenities: u.amenities || [],
          headline: u.headline,
        })),
      });
    }

    case "getUnitDetails": {
      const unit = await storage.getPublishedUnitById(args.unitId as string);
      if (!unit) return JSON.stringify({ error: "Unit not found" });

      const property = await storage.getPublishedPropertyById(unit.propertyId);

      return JSON.stringify({
        unitId: unit.id,
        unitNumber: unit.unitNumber,
        bedrooms: unit.bedrooms,
        bathrooms: unit.bathrooms,
        sqft: unit.sqft,
        rent: unit.currentRent,
        amenities: unit.amenities || [],
        headline: unit.headline,
        description: unit.publicDescription,
        floorPlan: unit.floorPlan,
        photos: unit.photos || [],
        virtualTourUrl: unit.virtualTourUrl,
        property: property ? {
          id: property.id,
          name: property.name,
          address: property.address,
        } : null,
      });
    }

    case "checkAvailability": {
      const propertyId = args.propertyId as string;
      const property = await storage.getPublishedPropertyById(propertyId);
      if (!property) return JSON.stringify({ error: "Property not found" });

      const generatedSlots = await availabilityEngine.generateTourSlots(property.tenantId, propertyId);

      if (generatedSlots.length === 0) {
        return JSON.stringify({ propertyId, propertyName: property.name, slots: [], message: "No available tour slots at this property in the next 14 days." });
      }

      return JSON.stringify({
        propertyId,
        propertyName: property.name,
        slots: generatedSlots.map(s => ({
          startTime: s.startTime.toISOString(),
          endTime: s.endTime.toISOString(),
        })),
      });
    }

    case "bookTour": {
      const { propertyId, startTime: startTimeStr, prospectName, prospectPhone, prospectEmail,
        preferredBedrooms, preferredBudget, unitIdOfInterest } = args as {
        propertyId: string; startTime: string; prospectName: string; prospectPhone: string;
        prospectEmail: string; preferredBedrooms?: number; preferredBudget?: number; unitIdOfInterest?: string;
      };

      const property = await storage.getPublishedPropertyById(propertyId);
      if (!property) return JSON.stringify({ error: "Property not found" });

      const tourStart = new Date(startTimeStr);
      if (isNaN(tourStart.getTime())) return JSON.stringify({ error: "Invalid start time format" });
      const tourEnd = new Date(tourStart.getTime() + 60 * 60 * 1000);

      const generatedSlots = await availabilityEngine.generateTourSlots(property.tenantId, propertyId);
      const matchingSlot = generatedSlots.find(s =>
        Math.abs(s.startTime.getTime() - tourStart.getTime()) < 60000
      );
      if (!matchingSlot) {
        return JSON.stringify({ error: "This time slot is not available. Please check availability again for current open slots." });
      }

      const prospectId = `prospect_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      const lockResult = await availabilityEngine.requestPropertySoftLock(
        property.tenantId,
        prospectId,
        propertyId,
        tourStart,
        tourEnd,
      );

      if (!lockResult.success) {
        return JSON.stringify({ error: lockResult.reason || "Unable to reserve this time slot" });
      }

      const conversation = await storage.createOrUpdateLeadConversation({
        tenantId: property.tenantId,
        prospectId,
        prospectName,
        prospectPhone,
        prospectEmail,
        source: "WEBSITE_CHAT",
        currentState: "SOFT_LOCKED",
        activePropertyId: propertyId,
        activeUnitId: unitIdOfInterest || null, // Stored as a preference hint, not a booking constraint
        preferredBedrooms: preferredBedrooms || null,
        preferredBudget: preferredBudget || null,
        tourStartTime: tourStart,
        tourEndTime: tourEnd,
      });

      const tenant = await storage.getTenant(property.tenantId);
      const tenantSettings = await storage.getTenantSettings(property.tenantId);

      const agent = lockResult.agentId
        ? await storage.getAgent(property.tenantId, lockResult.agentId)
        : null;
      const agentName = agent?.name;

      const tz = tenantSettings.timezone || 'America/Chicago';
      const tourDateStr = tourStart.toLocaleString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit', timeZone: tz, timeZoneName: 'short',
      });

      sendBookingConfirmation({
        prospectName,
        prospectEmail,
        propertyName: property.name,
        propertyAddress: property.address,
        tourStart,
        tourEnd,
        agentName,
        tenantName: tenant?.name,
        tenantFromEmail: tenantSettings.fromEmail || undefined,
        tenantReplyToEmail: tenantSettings.replyToEmail || undefined,
        tenantTimezone: tz,
      }).catch(() => {});

      sendSMS(
        prospectPhone,
        `Hi ${prospectName}! Your tour at ${property.name} is booked for ${tourDateStr}. Address: ${property.address || 'TBD'}. ${agentName ? `Your guide: ${agentName}. ` : ''}Reply CANCEL to cancel.`
      ).catch(() => {});

      if (agent?.email) {
        sendAgentTourNotification({
          agentName: agent.name,
          agentEmail: agent.email,
          prospectName,
          prospectPhone,
          prospectEmail,
          propertyName: property.name,
          propertyAddress: property.address,
          tourStart,
          tourEnd,
          preferredBedrooms: preferredBedrooms || null,
          preferredBudget: preferredBudget || null,
          tenantName: tenant?.name,
          tenantFromEmail: tenantSettings.fromEmail || undefined,
          tenantTimezone: tz,
        }).catch(() => {});

        if (agent.phone) {
          sendSMS(
            agent.phone,
            `New tour booked: ${prospectName} at ${property.name} on ${tourDateStr}. Looking for: ${preferredBedrooms ? preferredBedrooms + 'BR' : 'any'}${preferredBudget ? ', $' + preferredBudget + '/mo budget' : ''}. Contact: ${prospectPhone}`
          ).catch(() => {});
        }
      }

      return JSON.stringify({
        success: true,
        lockId: lockResult.lockId,
        expiresAt: lockResult.expiresAt,
        conversationId: conversation.id,
        prospectId,
        agentName: agentName || "A leasing agent will be assigned",
        tourTime: { start: tourStart.toISOString(), end: tourEnd.toISOString() },
        propertyName: property.name,
        propertyAddress: property.address,
        message: "Tour successfully booked! A confirmation email has been sent with all the details.",
      });
    }

    case "lookupBooking": {
      const phone = args.phone as string | undefined;
      const email = args.email as string | undefined;

      if (!phone && !email) {
        return JSON.stringify({ error: "Please provide a phone number or email address to look up the booking." });
      }

      const conversations = await storage.findLeadConversationsByContact(tenantId, phone, email);

      if (conversations.length === 0) {
        return JSON.stringify({ results: [], message: "No bookings found for that contact information." });
      }

      const results = [];
      for (const conv of conversations) {
        const property = conv.activePropertyId
          ? await storage.getPublishedPropertyById(conv.activePropertyId)
          : null;

        results.push({
          prospectId: conv.prospectId,
          prospectName: conv.prospectName,
          state: conv.currentState,
          propertyId: conv.activePropertyId,
          propertyName: property?.name,
          propertyAddress: property?.address,
          tourStart: conv.tourStartTime,
          tourEnd: conv.tourEndTime,
          preferredBedrooms: conv.preferredBedrooms,
          preferredBudget: conv.preferredBudget,
          createdAt: conv.createdAt,
        });
      }

      return JSON.stringify({ results, message: results.length > 0 ? `Found ${results.length} booking(s).` : "No active bookings found." });
    }

    case "cancelTour": {
      const prospectId = args.prospectId as string;
      if (!prospectId) {
        return JSON.stringify({ error: "Prospect ID is required to cancel a tour." });
      }

      const conversation = await storage.getLeadConversation(prospectId);
      if (!conversation) {
        return JSON.stringify({ error: "No booking found for that prospect." });
      }

      if (conversation.tenantId !== tenantId) {
        return JSON.stringify({ error: "Booking not found." });
      }

      const activeStates = ["SOFT_LOCKED", "CONFIRMED_PENDING_PMS", "CONFIRMING", "SYNCED"];
      if (!activeStates.includes(conversation.currentState)) {
        return JSON.stringify({ error: `This booking is in state '${conversation.currentState}' and cannot be cancelled.` });
      }

      const softLocks = await storage.getSoftLocksByProspectId(prospectId);
      for (const lock of softLocks) {
        await availabilityEngine.breakSoftLock(lock.id);
      }

      if (conversation.activePropertyId) {
        const now = new Date();
        const twoWeeksOut = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
        const slots = await storage.getBookedSlotsForProperty(tenantId, conversation.activePropertyId, now, twoWeeksOut);
        for (const slot of slots) {
          if (slot.status === "BOOKED" && slot.source === `NEGOTIATION:${prospectId}`) {
            await bookingService.cancelBooking(slot.id);
          }
        }
      }

      await storage.updateLeadConversationState(prospectId, "INQUIRY");
      await storage.updateLeadDisposition(conversation.id, "CANCELLED");

      if (conversation.prospectEmail) {
        const property = conversation.activePropertyId
          ? await storage.getPublishedPropertyById(conversation.activePropertyId)
          : null;
        const tenant = await storage.getTenant(tenantId);
        const cancelSettings = await storage.getTenantSettings(tenantId);

        sendCancellationNotice({
          prospectName: conversation.prospectName || 'Valued Prospect',
          prospectEmail: conversation.prospectEmail,
          propertyName: property?.name,
          propertyAddress: property?.address,
          tourStart: conversation.tourStartTime || new Date(),
          tenantName: tenant?.name,
          tenantFromEmail: cancelSettings.fromEmail || undefined,
          tenantReplyToEmail: cancelSettings.replyToEmail || undefined,
          tenantTimezone: cancelSettings.timezone || undefined,
        }).catch(() => {});
      }

      return JSON.stringify({
        success: true,
        prospectId,
        message: "Tour has been cancelled and the time slot has been released.",
      });
    }

    default:
      return JSON.stringify({ error: `Unknown tool: ${name}` });
  }
}

export interface ChatResult {
  reply: string;
  conversationId?: string;
  prospectId?: string;
}

export async function processChatMessage(
  sessionId: string,
  userMessage: string,
): Promise<ChatResult> {
  const session = await storage.getChatSession(sessionId);
  if (!session) {
    throw new Error("Chat session not found");
  }

  const history = (session.messageHistory || []) as Array<{ role: string; content: string }>;
  history.push({ role: "user", content: userMessage });

  const tenantSettings = await storage.getTenantSettings(session.tenantId);
  const systemPrompt = buildSystemPrompt(tenantSettings);

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    ...history.map(m => ({ role: m.role as "user" | "assistant", content: m.content })),
  ];

  let result: ChatResult = { reply: "" };

  try {
    let response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages,
      tools: TOOLS,
      tool_choice: "auto",
      max_tokens: 1024,
      temperature: 0.7,
    });

    let assistantMessage = response.choices[0]?.message;
    let iterations = 0;
    const MAX_ITERATIONS = 5;

    while (assistantMessage?.tool_calls && assistantMessage.tool_calls.length > 0 && iterations < MAX_ITERATIONS) {
      iterations++;
      const toolMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];

      toolMessages.push({
        role: "assistant",
        content: assistantMessage.content,
        tool_calls: assistantMessage.tool_calls,
      });

      for (const toolCall of assistantMessage.tool_calls) {
        const tc = toolCall as { id: string; type: string; function: { name: string; arguments: string } };
        const toolArgs = JSON.parse(tc.function.arguments);
        const toolResult = await executeToolCall(tc.function.name, toolArgs, session.tenantId);

        if (tc.function.name === "bookTour") {
          const parsed = JSON.parse(toolResult);
          if (parsed.success) {
            result.conversationId = parsed.conversationId;
            result.prospectId = parsed.prospectId;
          }
        }

        toolMessages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: toolResult,
        });
      }

      messages.push(...toolMessages);

      response = await openai.chat.completions.create({
        model: "gpt-4o",
        messages,
        tools: TOOLS,
        tool_choice: "auto",
        max_tokens: 1024,
        temperature: 0.7,
      });

      assistantMessage = response.choices[0]?.message;
    }

    result.reply = assistantMessage?.content || "I'm sorry, I had trouble processing your request. Could you try again?";
  } catch (error) {
    console.error("Chat AI error:", error);
    result.reply = "I'm sorry, I'm having trouble right now. Please try again in a moment, or contact our leasing office directly for assistance.";
  }

  history.push({ role: "assistant", content: result.reply });

  await storage.updateChatSession(sessionId, {
    messageHistory: history,
    ...(result.conversationId ? { conversationId: result.conversationId } : {}),
    ...(result.prospectId ? { prospectId: result.prospectId } : {}),
  });

  return result;
}

export async function startChatSession(tenantId: string): Promise<{ sessionId: string; greeting: string }> {
  const tenant = await storage.getTenant(tenantId);
  const tenantName = tenant?.name || "our community";
  const tenantSettings = await storage.getTenantSettings(tenantId);

  const greeting = tenantSettings.aiGreetingMessage
    ? tenantSettings.aiGreetingMessage
    : `Hi there! Welcome to ${tenantName}. I'm your AI leasing assistant and I can help you find the perfect apartment and schedule a tour. What are you looking for?`;

  const session = await storage.createChatSession({
    tenantId,
    messageHistory: [{ role: "assistant", content: greeting }],
  });

  return { sessionId: session.id, greeting };
}
