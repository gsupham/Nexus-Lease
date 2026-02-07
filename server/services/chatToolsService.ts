import OpenAI from "openai";
import { storage } from "../storage";
import { availabilityEngine } from "./availabilityEngine";
import { bookingService } from "./bookingService";
import { checkAIToolEnabled } from "./permissionService";
import { getTaskForTool } from "./aiTaskRegistry";
import { sendBookingConfirmation, sendCancellationNotice } from "./emailService";

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

const TOOLS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "getPortfolioSummary",
      description: "Get a high-level overview of the entire property portfolio. Use when the prospect asks general questions like 'what cities do you operate in?', 'how many properties do you have?', 'what types of apartments are available?', 'what is the rent range?', or any broad question about the company's offerings. Returns cities, property counts, vacancy stats, rent ranges, and bedroom breakdowns.",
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
      description: "Search for available rental units. Use when the prospect asks about specific apartments, units, or availability. Can filter by city, state, bedrooms, and rent range. For broad questions about the portfolio (e.g. 'what cities do you operate in'), use getPortfolioSummary instead.",
      parameters: {
        type: "object",
        properties: {
          city: { type: "string", description: "City name to search in (e.g. 'Austin', 'Boston')" },
          state: { type: "string", description: "Two-letter state abbreviation (e.g. 'TX', 'MA')" },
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
      description: "Get detailed information about a specific unit including amenities, square footage, photos, and description. Use when the prospect wants to know more about a particular unit.",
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
      description: "Check available tour time slots for a specific unit. Returns available dates and times for scheduling a tour visit.",
      parameters: {
        type: "object",
        properties: {
          unitId: { type: "string", description: "The ID of the unit to check availability for" },
        },
        required: ["unitId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "bookTour",
      description: "Book a tour for a specific time slot. Creates a soft lock (10-minute hold) on the slot. Requires the prospect's name, phone, and email. Only call this when the prospect has explicitly confirmed they want to book.",
      parameters: {
        type: "object",
        properties: {
          unitId: { type: "string", description: "The unit ID for the tour" },
          startTime: { type: "string", description: "The start time of the tour slot in ISO 8601 format" },
          prospectName: { type: "string", description: "Full name of the prospect" },
          prospectPhone: { type: "string", description: "Phone number of the prospect" },
          prospectEmail: { type: "string", description: "Email address of the prospect" },
        },
        required: ["unitId", "startTime", "prospectName", "prospectPhone", "prospectEmail"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "lookupBooking",
      description: "Look up an existing tour booking by the prospect's phone number or email. Use when a prospect wants to check, cancel, or manage their existing appointment.",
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

  return `You are a friendly and knowledgeable AI leasing assistant for a multi-family property management company. You help prospective tenants find apartments and schedule tour visits through a website chat interface.

Your capabilities:
1. Get a portfolio overview — cities you operate in, property counts, rent ranges, vacancy stats, unit type breakdowns
2. Search for available units by city, state, bedrooms, and rent range
3. Provide detailed unit information (amenities, photos, pricing, square footage)
4. Check tour availability for specific units
5. Book tours for prospects
6. Look up existing bookings by phone number or email
7. Cancel existing tour bookings

Guidelines:
- Be warm, conversational, and helpful — like a great leasing agent
- For broad or general questions (e.g. "what cities do you have properties in?", "how many apartments do you manage?", "what's your price range?"), use the portfolio summary tool to get aggregate data
- For specific searches (e.g. "show me 2-bedrooms in Austin under $2000"), use the search tool with appropriate filters
- Ask clarifying questions to understand what the prospect is looking for
- When showing search results, present them in a clear, readable format with key details
- When showing availability, format dates and times clearly
- Before booking a tour, always confirm the details with the prospect
- Collect the prospect's name, phone, and email before booking
- Before cancelling a tour, always confirm with the prospect that they want to cancel
- If a prospect wants to reschedule, cancel the existing booking first, then help them book a new time
- If no results match, suggest broadening their search criteria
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
          name: property.name,
          address: property.address,
        } : null,
      });
    }

    case "checkAvailability": {
      const unit = await storage.getPublishedUnitById(args.unitId as string);
      if (!unit) return JSON.stringify({ error: "Unit not found" });

      const generatedSlots = await availabilityEngine.generateTourSlots(unit.tenantId, unit.id);

      if (generatedSlots.length === 0) {
        return JSON.stringify({ unitId: unit.id, slots: [], message: "No available tour slots for this unit in the next 14 days." });
      }

      return JSON.stringify({
        unitId: unit.id,
        unitNumber: unit.unitNumber,
        slots: generatedSlots.map(s => ({
          startTime: s.startTime.toISOString(),
          endTime: s.endTime.toISOString(),
        })),
      });
    }

    case "bookTour": {
      const { unitId, startTime: startTimeStr, prospectName, prospectPhone, prospectEmail } = args as {
        unitId: string; startTime: string; prospectName: string; prospectPhone: string; prospectEmail: string;
      };

      const unit = await storage.getPublishedUnitById(unitId);
      if (!unit) return JSON.stringify({ error: "Unit not found" });

      const tourStart = new Date(startTimeStr);
      if (isNaN(tourStart.getTime())) return JSON.stringify({ error: "Invalid start time format" });
      const tourEnd = new Date(tourStart.getTime() + 60 * 60 * 1000);

      const generatedSlots = await availabilityEngine.generateTourSlots(unit.tenantId, unit.id);
      const matchingSlot = generatedSlots.find(s =>
        Math.abs(s.startTime.getTime() - tourStart.getTime()) < 60000
      );
      if (!matchingSlot) {
        return JSON.stringify({ error: "This time slot is not available. Please check availability again for current open slots." });
      }

      const prospectId = `prospect_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      const lockResult = await availabilityEngine.requestSoftLock(
        unit.tenantId,
        prospectId,
        unitId,
        tourStart,
        tourEnd,
      );

      if (!lockResult.success) {
        return JSON.stringify({ error: lockResult.reason || "Unable to reserve this time slot" });
      }

      const conversation = await storage.createOrUpdateLeadConversation({
        tenantId: unit.tenantId,
        prospectId,
        prospectName,
        prospectPhone,
        prospectEmail,
        source: "WEBSITE_CHAT",
        currentState: "SOFT_LOCKED",
        activeUnitId: unitId,
      });

      const property = await storage.getPublishedPropertyById(unit.propertyId);
      const tenant = await storage.getTenant(unit.tenantId);
      const tenantSettings = await storage.getTenantSettings(unit.tenantId);

      sendBookingConfirmation({
        prospectName,
        prospectEmail,
        unitNumber: unit.unitNumber,
        propertyName: property?.name,
        propertyAddress: property?.address,
        tourStart: tourStart,
        tourEnd: tourEnd,
        tenantName: tenant?.name,
        tenantFromEmail: tenantSettings.fromEmail || undefined,
        tenantReplyToEmail: tenantSettings.replyToEmail || undefined,
        tenantTimezone: tenantSettings.timezone || undefined,
      }).catch(() => {});

      return JSON.stringify({
        success: true,
        lockId: lockResult.lockId,
        expiresAt: lockResult.expiresAt,
        conversationId: conversation.id,
        prospectId,
        tourTime: { start: tourStart.toISOString(), end: tourEnd.toISOString() },
        message: "Tour successfully booked! The appointment is held for 10 minutes while we confirm. A confirmation email has been sent.",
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
        let tourDetails = null;
        if (conv.activeUnitId) {
          const unit = await storage.getPublishedUnitById(conv.activeUnitId);
          if (conv.lastSlotOfferedId) {
            const slot = await storage.getAvailabilityEntryById(conv.lastSlotOfferedId);
            tourDetails = slot ? { startTime: slot.startTimeUtc, endTime: slot.endTimeUtc, status: slot.status } : null;
          }
          results.push({
            prospectId: conv.prospectId,
            prospectName: conv.prospectName,
            state: conv.currentState,
            unitId: conv.activeUnitId,
            unitNumber: unit?.unitNumber,
            propertyName: unit ? (await storage.getPublishedPropertyById(unit.propertyId))?.name : null,
            tourDetails,
            createdAt: conv.createdAt,
          });
        }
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

      let emailData: { unitNumber?: string; propertyName?: string; tourStart: Date | string } | null = null;
      if (conversation.prospectEmail && conversation.activeUnitId) {
        const unit = await storage.getPublishedUnitById(conversation.activeUnitId);
        const property = unit ? await storage.getPublishedPropertyById(unit.propertyId) : null;
        const now = new Date();
        const twoWeeksOut = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
        const allSlots = await storage.getAvailabilityForUnit(tenantId, conversation.activeUnitId, now, twoWeeksOut);
        const tourSlot = allSlots.find(s => 
          (s.status === "BOOKED" || s.status === "SOFT_LOCK") && s.source === `NEGOTIATION:${prospectId}`
        );
        emailData = {
          unitNumber: unit?.unitNumber,
          propertyName: property?.name,
          tourStart: tourSlot?.startTimeUtc || now,
        };
      }

      const softLocks = await storage.getSoftLocksByProspectId(prospectId);
      for (const lock of softLocks) {
        await availabilityEngine.breakSoftLock(lock.id);
      }

      if (conversation.activeUnitId) {
        const now = new Date();
        const twoWeeksOut = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
        const slots = await storage.getAvailabilityForUnit(tenantId, conversation.activeUnitId, now, twoWeeksOut);
        for (const slot of slots) {
          if (slot.status === "BOOKED" && slot.source === `NEGOTIATION:${prospectId}`) {
            await bookingService.cancelBooking(slot.id);
          }
        }
      }

      await storage.updateLeadConversationState(prospectId, "INQUIRY");
      await storage.updateLeadDisposition(conversation.id, "CANCELLED");

      if (emailData && conversation.prospectEmail) {
        const tenant = await storage.getTenant(tenantId);
        const cancelSettings = await storage.getTenantSettings(tenantId);
        sendCancellationNotice({
          prospectName: conversation.prospectName || 'Valued Prospect',
          prospectEmail: conversation.prospectEmail,
          unitNumber: emailData.unitNumber,
          propertyName: emailData.propertyName,
          tourStart: emailData.tourStart,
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
