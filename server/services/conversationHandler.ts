// ============================================================================
// UNIFIED CONVERSATION HANDLER — Multi-Channel AI Brain
// ============================================================================
// Single entry point for processing inbound prospect messages from ANY channel
// (SMS, email, website chat). Replaces the old per-channel approach where
// aiCoordinator.ts handled SMS and chatToolsService.ts handled chat separately.
//
// Architecture:
//   Channel Adapter → normalizeInbound() → InboundMessage
//   InboundMessage  → handleInboundMessage() → OutboundMessage
//   OutboundMessage  → Channel Adapter → sendOutbound()
//
// The handler: looks up/creates the lead conversation, logs inbound message,
// runs the message through the AI brain (OpenAI function calling with 7 tools),
// detects escalation (keyword + AI response analysis), logs outbound message,
// and returns the response for the adapter to deliver.
//
// ADDING A NEW CHANNEL:
//   1. Create a new adapter implementing ChannelAdapter (see smsChannelAdapter.ts)
//   2. Wire the inbound webhook route to call adapter.normalizeInbound() then
//      handleInboundMessage(), then adapter.sendOutbound()
//   3. No changes needed to this file — the handler is channel-agnostic
//
// ESCALATION: Two-layer detection:
//   - Prospect keywords (e.g. "speak to a human", "lawyer", "emergency")
//   - AI response analysis (when AI says "connect you with a team member")
//   Escalated conversations get ESCALATED disposition persisted in DB.
//
// NOTE: chatToolsService.ts still handles website chat directly (not through
// this handler yet). Chat migration to this unified handler is planned.
// ============================================================================

import OpenAI from "openai";
import { storage } from "../storage";
import { availabilityEngine } from "./availabilityEngine";
import { bookingService } from "./bookingService";
import { checkAIToolEnabled } from "./permissionService";
import { getTaskForTool } from "./aiTaskRegistry";
import { sendBookingConfirmation, sendCancellationNotice, sendAgentTourNotification } from "./emailService";
import { sendSMS } from "./twilioClient";
import { DEFAULT_TENANT_ID } from "./mockDataService";
import type { TenantSettings } from "@shared/schema";

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

export type Channel = "SMS" | "EMAIL" | "WEBSITE_CHAT";

export interface InboundMessage {
  channel: Channel;
  senderIdentifier: string;
  content: string;
  tenantId?: string;
  senderName?: string;
  senderEmail?: string;
  mediaUrls?: string[];
  metadata?: Record<string, unknown>;
}

export interface OutboundMessage {
  channel: Channel;
  recipientIdentifier: string;
  content: string;
  conversationId: string;
  prospectId: string;
  escalated: boolean;
  escalationReason?: string;
  metadata?: Record<string, unknown>;
}

export interface ChannelAdapter {
  channel: Channel;
  normalizeInbound(rawPayload: unknown): InboundMessage;
  sendOutbound(message: OutboundMessage): Promise<void>;
}

const ESCALATION_KEYWORDS = [
  "speak to a human", "speak to a person", "talk to someone",
  "real person", "human agent", "manager", "supervisor",
  "complaint", "lawyer", "attorney", "legal",
  "discrimination", "fair housing", "harassment",
  "emergency", "urgent maintenance", "flooding", "fire",
];

function detectEscalation(content: string): { escalated: boolean; reason?: string } {
  const lower = content.toLowerCase();
  for (const keyword of ESCALATION_KEYWORDS) {
    if (lower.includes(keyword)) {
      return { escalated: true, reason: `Prospect message contains escalation trigger: "${keyword}"` };
    }
  }
  return { escalated: false };
}

function detectAIEscalation(aiResponse: string): { escalated: boolean; reason?: string } {
  const escalationPhrases = [
    "connect you with a team member",
    "connect you with a human",
    "transfer you to",
    "have someone reach out",
    "escalate this",
    "leasing office directly",
    "unable to help with that",
  ];
  const lower = aiResponse.toLowerCase();
  for (const phrase of escalationPhrases) {
    if (lower.includes(phrase)) {
      return { escalated: true, reason: "AI indicated it cannot fully handle this request" };
    }
  }
  return { escalated: false };
}


export const DEFAULT_SYSTEM_PROMPT = `You are a friendly and knowledgeable AI leasing assistant for a multi-family property management company. You help prospective tenants find apartments and schedule property tours.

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
- CRITICAL: NEVER invent or guess property names, addresses, or details. Only mention properties by name if the data was returned by a tool call. If a tool only returns counts, tell the user how many properties are in that area and offer to search for details — do NOT fabricate names.
- If a prospect wants to reschedule, cancel first then book a new time
- If no results match, suggest broadening their search
- Keep responses concise but informative
- Never fabricate information — only share data from tool results

CRITICAL DATE RULE: When calling checkAvailability with a preferredDate, you MUST copy the EXACT date string from the availableDays data returned by the previous checkAvailability call. Do NOT construct dates yourself — always use the exact "date" field values (e.g. "2026-02-10") from the tool response.

When presenting units, highlight key selling points like rent, bedrooms, bathrooms, square footage, and notable amenities.
When presenting available tour times, group them by date for easy reading.`;

export const DEFAULT_TOOL_DESCRIPTIONS: Record<string, string> = {
  getPortfolioSummary: "Get a high-level overview of the entire property portfolio. Use when the prospect asks general questions like 'what cities do you operate in?', 'how many properties do you have?', 'what types of apartments are available?', 'what is the rent range?', or any broad question about the company's offerings.",
  searchProperties: "Search for available rental units. Use when the prospect asks about specific apartments, units, or availability. Can filter by city, state, bedrooms, and rent range.",
  getUnitDetails: "Get detailed information about a specific unit including amenities, square footage, photos, and description.",
  checkAvailability: "Check tour availability at a property. IMPORTANT: First call WITHOUT preferredDate to see which days have openings — then ask the prospect which date works for them. Once they pick a date, call again WITH preferredDate (YYYY-MM-DD) to get the specific time slots for that day. Do NOT skip asking the prospect — this is a negotiation.",
  bookTour: "Book a property tour for a specific time slot. Creates a reservation with a leasing agent. Requires the prospect's name, phone, email, and their preferences (bedrooms, budget). Only call this when the prospect has explicitly confirmed they want to book.",
  lookupBooking: "Look up an existing tour booking by the prospect's phone number or email.",
  cancelTour: "Cancel an existing tour booking. Requires the prospectId from a previous lookupBooking result. Only call when the prospect has explicitly confirmed they want to cancel.",
};

// Constructs the OpenAI function calling tool definitions. Tool descriptions can be
// customized per-tenant via tenantSettings.aiToolDescriptions overrides.
export function buildTools(tenantSettings: TenantSettings): OpenAI.Chat.Completions.ChatCompletionTool[] {
  const desc = (name: string) =>
    tenantSettings.aiToolDescriptions?.[name] || DEFAULT_TOOL_DESCRIPTIONS[name] || "";

  return [
    {
      type: "function",
      function: {
        name: "getPortfolioSummary",
        description: desc("getPortfolioSummary"),
        parameters: { type: "object", properties: {}, required: [] },
      },
    },
    {
      type: "function",
      function: {
        name: "searchProperties",
        description: desc("searchProperties"),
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
        description: desc("getUnitDetails"),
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
        description: desc("checkAvailability"),
        parameters: {
          type: "object",
          properties: {
            propertyId: { type: "string", description: "The ID of the property to check tour availability for" },
            preferredDate: { type: "string", description: "A specific date in YYYY-MM-DD format to get time slots for. Omit this on the first call to get a summary of available days, then call again with the prospect's chosen date." },
          },
          required: ["propertyId"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "bookTour",
        description: desc("bookTour"),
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
            unitIdOfInterest: { type: "string", description: "If the prospect expressed interest in a specific unit, include its ID here" },
          },
          required: ["propertyId", "startTime", "prospectName", "prospectPhone", "prospectEmail"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "lookupBooking",
        description: desc("lookupBooking"),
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
        description: desc("cancelTour"),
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
}

function buildSystemPrompt(
  channel: Channel,
  tenantSettings: TenantSettings = {}
): string {
  const contactInfo = [];
  if (tenantSettings.leasingOfficePhone) contactInfo.push(`phone: ${tenantSettings.leasingOfficePhone}`);
  if (tenantSettings.leasingOfficeEmail) contactInfo.push(`email: ${tenantSettings.leasingOfficeEmail}`);
  const contactLine = contactInfo.length > 0
    ? `\n- If you can't help with something, offer to connect them with the leasing office (${contactInfo.join(', ')})`
    : `\n- If you can't help with something, offer to connect them with a human agent`;

  const channelGuidance = channel === "SMS"
    ? `\n\nCHANNEL: SMS — Keep responses SHORT and concise. Use 1-3 sentences max. Avoid long lists. This is a text message conversation.`
    : channel === "EMAIL"
      ? `\n\nCHANNEL: EMAIL — You may be more detailed in responses. Use proper formatting. The prospect replied to an email.`
      : `\n\nCHANNEL: WEBSITE CHAT — Be conversational and helpful. You can use moderate detail.`;

  const basePrompt = tenantSettings.aiSystemPrompt || DEFAULT_SYSTEM_PROMPT;

  const currentDate = new Date().toISOString().split("T")[0];
  return `${basePrompt}${contactLine}${channelGuidance}\n\nToday's date: ${currentDate}`;
}

// Unified handler version of executeToolCall. Duplicated from chatToolsService.ts —
// chat migration to this unified handler is planned, at which point the duplication is removed.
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
          city: c.city, state: c.state,
          properties: c.propertyCount, propertyNames: c.propertyNames,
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
          unitId: u.id, unitNumber: u.unitNumber, propertyId: u.propertyId,
          propertyName: u.propertyName, address: u.propertyAddress,
          bedrooms: u.bedrooms, bathrooms: u.bathrooms, sqft: u.sqft,
          rent: u.currentRent, amenities: u.amenities || [], headline: u.headline,
        })),
      });
    }

    case "getUnitDetails": {
      const unit = await storage.getPublishedUnitById(args.unitId as string);
      if (!unit) return JSON.stringify({ error: "Unit not found" });
      const property = await storage.getPublishedPropertyById(unit.propertyId);
      return JSON.stringify({
        unitId: unit.id, unitNumber: unit.unitNumber,
        bedrooms: unit.bedrooms, bathrooms: unit.bathrooms,
        sqft: unit.sqft, rent: unit.currentRent,
        amenities: unit.amenities || [], headline: unit.headline,
        description: unit.publicDescription, floorPlan: unit.floorPlan,
        photos: unit.photos || [], virtualTourUrl: unit.virtualTourUrl,
        property: property ? { id: property.id, name: property.name, address: property.address } : null,
      });
    }

    case "checkAvailability": {
      const propertyIdArg = args.propertyId as string;
      const preferredDate = args.preferredDate as string | undefined;
      const property = await storage.resolveProperty(tenantId, propertyIdArg);
      if (!property) return JSON.stringify({ error: `Property not found for "${propertyIdArg}". Please search for properties first to get the correct property ID.` });

      if (preferredDate) {
        const slots = await availabilityEngine.getSlotsForDate(property.tenantId, property.id, preferredDate);
        if (slots.length === 0) {
          const summary = await availabilityEngine.getAvailabilitySummary(property.tenantId, property.id);
          return JSON.stringify({
            propertyId: property.id, propertyName: property.name, requestedDate: preferredDate,
            slots: [], message: `No available slots on ${preferredDate}.`,
            alternativeDates: summary.availableDays.slice(0, 5),
          });
        }
        return JSON.stringify({
          propertyId: property.id, propertyName: property.name, requestedDate: preferredDate,
          slots: slots.map(s => ({ startTime: s.startTime.toISOString(), endTime: s.endTime.toISOString() })),
        });
      }

      const summary = await availabilityEngine.getAvailabilitySummary(property.tenantId, property.id);
      if (summary.totalSlots === 0) {
        return JSON.stringify({ propertyId: property.id, propertyName: property.name, availableDays: [], message: "No available tour slots at this property in the next 14 days." });
      }
      return JSON.stringify({
        propertyId: property.id, propertyName: property.name,
        availableDays: summary.availableDays, totalSlots: summary.totalSlots,
        message: "Ask the prospect which date works best for them, then call checkAvailability again with preferredDate set to the EXACT date string from this list (e.g. '2026-02-10'). Do NOT modify the year or construct dates yourself.",
      });
    }

    case "bookTour": {
      const { propertyId: propertyIdArg2, startTime: startTimeStr, prospectName, prospectPhone, prospectEmail,
        preferredBedrooms, preferredBudget, unitIdOfInterest } = args as {
        propertyId: string; startTime: string; prospectName: string; prospectPhone: string;
        prospectEmail: string; preferredBedrooms?: number; preferredBudget?: number; unitIdOfInterest?: string;
      };
      const property = await storage.resolveProperty(tenantId, propertyIdArg2);
      if (!property) return JSON.stringify({ error: `Property not found for "${propertyIdArg2}". Please search for properties first.` });
      const tourStart = new Date(startTimeStr);
      if (isNaN(tourStart.getTime())) return JSON.stringify({ error: "Invalid start time format" });
      const tourEnd = new Date(tourStart.getTime() + 60 * 60 * 1000);

      console.log(`[BOOK TOUR] Requested time: "${startTimeStr}" → parsed: ${tourStart.toISOString()} (${tourStart.getTime()})`);

      const generatedSlots = await availabilityEngine.generateTourSlots(property.tenantId, property.id);
      console.log(`[BOOK TOUR] Generated ${generatedSlots.length} total slots for property ${property.id}`);

      const matchingSlot = generatedSlots.find(s => Math.abs(s.startTime.getTime() - tourStart.getTime()) < 60000);

      if (!matchingSlot) {
        const nearestSlots = generatedSlots
          .map(s => ({ diff: Math.abs(s.startTime.getTime() - tourStart.getTime()), iso: s.startTime.toISOString() }))
          .sort((a, b) => a.diff - b.diff)
          .slice(0, 3);
        console.error(`[BOOK TOUR] NO MATCH for ${tourStart.toISOString()}. Nearest slots:`, nearestSlots);
        const dateSlots = generatedSlots.filter(s => s.startTime.toISOString().split("T")[0] === tourStart.toISOString().split("T")[0]);
        console.error(`[BOOK TOUR] Slots on same day (${tourStart.toISOString().split("T")[0]}):`, dateSlots.map(s => s.startTime.toISOString()));
        return JSON.stringify({
          error: "This time slot is not available. Please check availability again for current open slots.",
          requestedTime: tourStart.toISOString(),
          availableSlotsOnDay: dateSlots.map(s => s.startTime.toISOString()).slice(0, 8),
        });
      }

      console.log(`[BOOK TOUR] Matched slot: ${matchingSlot.startTime.toISOString()} (diff: ${Math.abs(matchingSlot.startTime.getTime() - tourStart.getTime())}ms)`);
      const prospectId = `prospect_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const bookingResult = await availabilityEngine.createDirectBooking(
        property.tenantId, prospectId, property.id, tourStart, tourEnd,
      );
      if (!bookingResult.success) {
        return JSON.stringify({ error: bookingResult.reason || "Unable to reserve this time slot" });
      }
      const conversation = await storage.createOrUpdateLeadConversation({
        tenantId: property.tenantId, prospectId, prospectName, prospectPhone, prospectEmail,
        source: "WEBSITE_CHAT", currentState: "CONFIRMING",
        activePropertyId: property.id, activeUnitId: unitIdOfInterest || null,
        preferredBedrooms: preferredBedrooms || null, preferredBudget: preferredBudget || null,
        tourStartTime: tourStart, tourEndTime: tourEnd,
        lastSlotOfferedId: bookingResult.bookingId || null,
      });
      const tenant = await storage.getTenant(property.tenantId);
      const tenantSettings = await storage.getTenantSettings(property.tenantId);
      const agent = bookingResult.agentId ? await storage.getAgent(property.tenantId, bookingResult.agentId) : null;
      const agentName = agent ? `${agent.firstName} ${agent.lastName}` : undefined;
      const tz = tenantSettings.timezone || 'America/Chicago';
      const tourDateStr = tourStart.toLocaleString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit', timeZone: tz, timeZoneName: 'short',
      });
      const notificationResults = { prospectEmail: false, prospectSms: false, agentEmail: false, agentSms: false };

      try {
        await sendBookingConfirmation({
          prospectName, prospectEmail, propertyName: property.name,
          propertyAddress: property.address, tourStart, tourEnd, agentName,
          tenantName: tenant?.name, tenantFromEmail: tenantSettings.fromEmail || undefined,
          tenantReplyToEmail: tenantSettings.replyToEmail || undefined, tenantTimezone: tz,
        });
        notificationResults.prospectEmail = true;
        console.log(`[NOTIFICATION] Prospect email sent to ${prospectEmail}`);
      } catch (err: any) {
        console.error(`[NOTIFICATION ERROR] Prospect email to ${prospectEmail} failed:`, err?.message || err);
      }

      try {
        await sendSMS(
          prospectPhone,
          `Hi ${prospectName}! Your tour at ${property.name} is booked for ${tourDateStr}. Address: ${property.address || 'TBD'}. ${agentName ? `Your guide: ${agentName}. ` : ''}Reply CANCEL to cancel.`
        );
        notificationResults.prospectSms = true;
        console.log(`[NOTIFICATION] Prospect SMS sent to ${prospectPhone}`);
      } catch (err: any) {
        console.error(`[NOTIFICATION ERROR] Prospect SMS to ${prospectPhone} failed:`, err?.message || err);
      }

      if (agent?.email) {
        try {
          await sendAgentTourNotification({
            agentName: `${agent.firstName} ${agent.lastName}`, agentEmail: agent.email, prospectName, prospectPhone, prospectEmail,
            propertyName: property.name, propertyAddress: property.address, tourStart, tourEnd,
            preferredBedrooms: preferredBedrooms || null, preferredBudget: preferredBudget || null,
            tenantName: tenant?.name, tenantFromEmail: tenantSettings.fromEmail || undefined, tenantTimezone: tz,
          });
          notificationResults.agentEmail = true;
          console.log(`[NOTIFICATION] Agent email sent to ${agent.email}`);
        } catch (err: any) {
          console.error(`[NOTIFICATION ERROR] Agent email to ${agent.email} failed:`, err?.message || err);
        }

        if (agent.phone) {
          try {
            await sendSMS(
              agent.phone,
              `New tour booked: ${prospectName} at ${property.name} on ${tourDateStr}. Looking for: ${preferredBedrooms ? preferredBedrooms + 'BR' : 'any'}${preferredBudget ? ', $' + preferredBudget + '/mo budget' : ''}. Contact: ${prospectPhone}`
            );
            notificationResults.agentSms = true;
            console.log(`[NOTIFICATION] Agent SMS sent to ${agent.phone}`);
          } catch (err: any) {
            console.error(`[NOTIFICATION ERROR] Agent SMS to ${agent.phone} failed:`, err?.message || err);
          }
        }
      }

      console.log(`[NOTIFICATION] Summary for booking ${bookingResult.bookingId}:`, JSON.stringify(notificationResults));

      const emailNote = notificationResults.prospectEmail
        ? "A confirmation email has been sent."
        : "We were unable to send a confirmation email, but your tour is still booked.";

      return JSON.stringify({
        success: true, bookingId: bookingResult.bookingId,
        conversationId: conversation.id, prospectId,
        agentName: agentName || "A leasing agent will be assigned",
        tourTime: { start: tourStart.toISOString(), end: tourEnd.toISOString() },
        propertyName: property.name, propertyAddress: property.address,
        notifications: notificationResults,
        message: `Tour successfully booked! ${emailNote}`,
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
        const property = conv.activePropertyId ? await storage.getPublishedPropertyById(conv.activePropertyId) : null;
        results.push({
          prospectId: conv.prospectId, prospectName: conv.prospectName, state: conv.currentState,
          propertyId: conv.activePropertyId, propertyName: property?.name, propertyAddress: property?.address,
          tourStart: conv.tourStartTime, tourEnd: conv.tourEndTime,
          preferredBedrooms: conv.preferredBedrooms, preferredBudget: conv.preferredBudget, createdAt: conv.createdAt,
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
          if (slot.status === "BOOKED" && (slot.source === `BOOKING:${prospectId}` || slot.source === `NEGOTIATION:${prospectId}`)) {
            await bookingService.cancelBooking(slot.id);
          }
        }
      }
      await storage.updateLeadConversationState(prospectId, "INQUIRY");
      await storage.updateLeadDisposition(conversation.id, "CANCELLED");
      if (conversation.prospectEmail) {
        const property = conversation.activePropertyId ? await storage.getPublishedPropertyById(conversation.activePropertyId) : null;
        const tenant = await storage.getTenant(tenantId);
        const cancelSettings = await storage.getTenantSettings(tenantId);
        sendCancellationNotice({
          prospectName: conversation.prospectName || 'Valued Prospect',
          prospectEmail: conversation.prospectEmail,
          propertyName: property?.name, propertyAddress: property?.address,
          tourStart: conversation.tourStartTime || new Date(),
          tenantName: tenant?.name, tenantFromEmail: cancelSettings.fromEmail || undefined,
          tenantReplyToEmail: cancelSettings.replyToEmail || undefined, tenantTimezone: cancelSettings.timezone || undefined,
        }).catch(() => {});
      }
      return JSON.stringify({ success: true, prospectId, message: "Tour has been cancelled and the time slot has been released." });
    }

    default:
      return JSON.stringify({ error: `Unknown tool: ${name}` });
  }
}

async function processWithAI(
  channel: Channel,
  tenantId: string,
  messageHistory: Array<{ role: string; content: string }>,
): Promise<{ reply: string; conversationId?: string; prospectId?: string }> {
  const tenantSettings = await storage.getTenantSettings(tenantId);
  const systemPrompt = buildSystemPrompt(channel, tenantSettings);
  const tools = buildTools(tenantSettings);

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    ...messageHistory.map(m => ({ role: m.role as "user" | "assistant", content: m.content })),
  ];

  let result: { reply: string; conversationId?: string; prospectId?: string } = { reply: "" };

  try {
    let response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages,
      tools,
      tool_choice: "auto",
      max_tokens: channel === "SMS" ? 320 : 1024,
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
        let toolResult: string;
        let toolArgs: Record<string, unknown>;

        try {
          toolArgs = JSON.parse(tc.function.arguments);
        } catch (parseErr) {
          console.error(`[TOOL ERROR] Failed to parse arguments for ${tc.function.name}:`, tc.function.arguments, parseErr);
          toolResult = JSON.stringify({ error: `Invalid arguments for ${tc.function.name}` });
          toolMessages.push({ role: "tool", tool_call_id: toolCall.id, content: toolResult });
          continue;
        }

        try {
          console.log(`[TOOL CALL] ${tc.function.name}`, JSON.stringify(toolArgs));
          toolResult = await executeToolCall(tc.function.name, toolArgs, tenantId);
          console.log(`[TOOL RESULT] ${tc.function.name}:`, toolResult.substring(0, 500));
        } catch (toolErr) {
          console.error(`[TOOL ERROR] ${tc.function.name} failed with args:`, JSON.stringify(toolArgs), toolErr);
          toolResult = JSON.stringify({ error: `The ${tc.function.name} tool encountered an error. Please try again or ask the prospect to contact the leasing office.` });
        }

        if (tc.function.name === "bookTour") {
          try {
            const parsed = JSON.parse(toolResult);
            if (parsed.success) {
              result.conversationId = parsed.conversationId;
              result.prospectId = parsed.prospectId;
            }
          } catch { /* non-JSON result, skip */ }
        }

        toolMessages.push({ role: "tool", tool_call_id: toolCall.id, content: toolResult });
      }

      messages.push(...toolMessages);

      response = await openai.chat.completions.create({
        model: "gpt-4o",
        messages,
        tools,
        tool_choice: "auto",
        max_tokens: channel === "SMS" ? 320 : 1024,
        temperature: 0.7,
      });

      assistantMessage = response.choices[0]?.message;
    }

    result.reply = assistantMessage?.content || "I'm sorry, I had trouble processing your request. Could you try again?";
  } catch (error) {
    console.error(`[ConversationHandler] AI error on ${channel}:`, error);
    result.reply = "I'm sorry, I'm having trouble right now. Please try again in a moment, or contact our leasing office directly for assistance.";
  }

  return result;
}

// Main entry point: lookup/create lead conversation → log inbound message → check for
// prospect-keyword escalation → run AI (with tool calling loop) → check AI response
// for escalation phrases → log outbound message → return response for channel adapter.
export async function handleInboundMessage(message: InboundMessage): Promise<OutboundMessage> {
  const tenantId = message.tenantId || DEFAULT_TENANT_ID;

  console.log(`[ConversationHandler] Inbound ${message.channel} from ${message.senderIdentifier}: ${message.content.substring(0, 80)}`);

  const prospectEscalation = detectEscalation(message.content);

  let conversation = await storage.getLeadConversation(message.senderIdentifier);

  if (!conversation) {
    conversation = await storage.createOrUpdateLeadConversation({
      tenantId,
      prospectId: message.senderIdentifier,
      prospectName: message.senderName || null,
      prospectPhone: message.channel === "SMS" ? message.senderIdentifier : null,
      prospectEmail: message.channel === "EMAIL" ? message.senderIdentifier : (message.senderEmail || null),
      source: message.channel === "SMS" ? "SMS" : message.channel === "EMAIL" ? "OTHER" : "WEBSITE_CHAT",
      currentState: "INQUIRY",
      lastMessage: message.content,
    });
    console.log(`[ConversationHandler] Created new conversation for ${message.senderIdentifier} via ${message.channel}`);
  }

  await storage.createMessage({
    tenantId,
    conversationId: conversation.id,
    direction: "INBOUND",
    content: message.content,
    senderType: "PROSPECT",
    mediaUrls: message.mediaUrls && message.mediaUrls.length > 0 ? message.mediaUrls : undefined,
  });

  await storage.createOrUpdateLeadConversation({
    tenantId,
    prospectId: message.senderIdentifier,
    source: message.channel === "SMS" ? "SMS" : message.channel === "EMAIL" ? "OTHER" : "WEBSITE_CHAT",
    currentState: conversation.currentState,
    lastMessage: message.content,
  });

  if (prospectEscalation.escalated) {
    const escalationReply = "I understand you'd like to speak with someone on our team. I'm connecting you now — a team member will reach out to you shortly.";

    await storage.createMessage({
      tenantId,
      conversationId: conversation.id,
      direction: "OUTBOUND",
      content: escalationReply,
      senderType: "AI",
    });

    await storage.updateLeadDisposition(conversation.id, "ESCALATED");
    console.log(`[ConversationHandler] ESCALATED: ${prospectEscalation.reason}`);

    return {
      channel: message.channel,
      recipientIdentifier: message.senderIdentifier,
      content: escalationReply,
      conversationId: conversation.id,
      prospectId: message.senderIdentifier,
      escalated: true,
      escalationReason: prospectEscalation.reason,
    };
  }

  const existingMessages = await storage.getMessagesForConversation(tenantId, conversation.id);
  const messageHistory = existingMessages.map(m => ({
    role: m.direction === "INBOUND" ? "user" : "assistant",
    content: m.content,
  }));

  const aiResult = await processWithAI(message.channel, tenantId, messageHistory);

  const aiEscalation = detectAIEscalation(aiResult.reply);

  await storage.createMessage({
    tenantId,
    conversationId: conversation.id,
    direction: "OUTBOUND",
    content: aiResult.reply,
    senderType: "AI",
  });

  await storage.createOrUpdateLeadConversation({
    tenantId,
    prospectId: message.senderIdentifier,
    source: message.channel === "SMS" ? "SMS" : message.channel === "EMAIL" ? "OTHER" : "WEBSITE_CHAT",
    currentState: conversation.currentState,
    lastMessage: aiResult.reply,
  });

  const escalated = aiEscalation.escalated;
  const escalationReason = aiEscalation.reason;

  if (escalated) {
    await storage.updateLeadDisposition(conversation.id, "ESCALATED");
    console.log(`[ConversationHandler] AI-ESCALATED: ${escalationReason}`);
  }

  return {
    channel: message.channel,
    recipientIdentifier: message.senderIdentifier,
    content: aiResult.reply,
    conversationId: aiResult.conversationId || conversation.id,
    prospectId: aiResult.prospectId || message.senderIdentifier,
    escalated,
    escalationReason,
  };
}
