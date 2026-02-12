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

import { DEFAULT_SYSTEM_PROMPT, DEFAULT_TOOL_DESCRIPTIONS, buildTools as buildToolsFromHandler } from "./conversationHandler";
import type { TenantSettings } from "@shared/schema";

function buildSystemPrompt(tenantSettings: TenantSettings = {}): string {
  const contactInfo = [];
  if (tenantSettings.leasingOfficePhone) contactInfo.push(`phone: ${tenantSettings.leasingOfficePhone}`);
  if (tenantSettings.leasingOfficeEmail) contactInfo.push(`email: ${tenantSettings.leasingOfficeEmail}`);
  const contactLine = contactInfo.length > 0
    ? `\n- If you can't help with something, offer to connect them with the leasing office (${contactInfo.join(', ')})`
    : `\n- If you can't help with something, offer to connect them with a human agent`;

  const basePrompt = tenantSettings.aiSystemPrompt || DEFAULT_SYSTEM_PROMPT;

  const currentDate = new Date().toISOString().split("T")[0];
  return `${basePrompt}${contactLine}\n\nCHANNEL: WEBSITE CHAT — Be conversational and helpful. You can use moderate detail.\n\nToday's date: ${currentDate}`;
}

async function executeToolCall(name: string, args: Record<string, unknown>, tenantId: string): Promise<string> {
  const task = getTaskForTool(name);
  if (task) {
    const permCheck = await checkAIToolEnabled(tenantId, task.taskName);
    if (!permCheck.enabled) {
      return JSON.stringify({ disabled: true, message: permCheck.disabledMessage });
    }
  }

  // Each case maps to an AI tool that GPT-4o can invoke via function calling.
  // Permission checks run first via the AI task registry above.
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
          propertyNames: c.propertyNames,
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
      const propertyIdArg = args.propertyId as string;
      const preferredDate = args.preferredDate as string | undefined;
      console.log(`[CHECK AVAIL] Called with propertyId="${propertyIdArg}", preferredDate="${preferredDate || 'NONE'}", all args:`, JSON.stringify(args));
      const property = await storage.resolveProperty(tenantId, propertyIdArg);
      if (!property) return JSON.stringify({ error: `Property not found for "${propertyIdArg}". Please search for properties first to get the correct property ID.` });
      console.log(`[CHECK AVAIL] Resolved to property: ${property.name} (${property.id})`);

      if (preferredDate) {
        const slots = await availabilityEngine.getSlotsForDate(property.tenantId, property.id, preferredDate);
        console.log(`[CHECK AVAIL] getSlotsForDate("${preferredDate}") returned ${slots.length} slots`);

        if (slots.length === 0) {
          const summary = await availabilityEngine.getAvailabilitySummary(property.tenantId, property.id);
          console.log(`[CHECK AVAIL] No slots for "${preferredDate}", returning ${summary.availableDays.length} alternative days`);
          return JSON.stringify({
            propertyId: property.id,
            propertyName: property.name,
            requestedDate: preferredDate,
            slots: [],
            message: `No available slots on ${preferredDate}.`,
            alternativeDates: summary.availableDays.slice(0, 5),
          });
        }

        return JSON.stringify({
          propertyId: property.id,
          propertyName: property.name,
          requestedDate: preferredDate,
          slots: slots.map(s => ({
            startTime: s.startTime.toISOString(),
            endTime: s.endTime.toISOString(),
          })),
        });
      }

      const summary = await availabilityEngine.getAvailabilitySummary(property.tenantId, property.id);

      if (summary.totalSlots === 0) {
        return JSON.stringify({ propertyId: property.id, propertyName: property.name, availableDays: [], message: "No available tour slots at this property in the next 14 days." });
      }

      return JSON.stringify({
        propertyId: property.id,
        propertyName: property.name,
        availableDays: summary.availableDays,
        totalSlots: summary.totalSlots,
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

      const matchingSlot = generatedSlots.find(s =>
        Math.abs(s.startTime.getTime() - tourStart.getTime()) < 60000
      );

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
        property.tenantId,
        prospectId,
        property.id,
        tourStart,
        tourEnd,
      );

      if (!bookingResult.success) {
        return JSON.stringify({ error: bookingResult.reason || "Unable to reserve this time slot" });
      }

      const conversation = await storage.createOrUpdateLeadConversation({
        tenantId: property.tenantId,
        prospectId,
        prospectName,
        prospectPhone,
        prospectEmail,
        source: "WEBSITE_CHAT",
        currentState: "CONFIRMING",
        activePropertyId: property.id,
        activeUnitId: unitIdOfInterest || null,
        preferredBedrooms: preferredBedrooms || null,
        preferredBudget: preferredBudget || null,
        tourStartTime: tourStart,
        tourEndTime: tourEnd,
        lastSlotOfferedId: bookingResult.bookingId || null,
      });

      const tenant = await storage.getTenant(property.tenantId);
      const tenantSettings = await storage.getTenantSettings(property.tenantId);

      const agent = bookingResult.agentId
        ? await storage.getAgent(property.tenantId, bookingResult.agentId)
        : null;
      const agentName = agent ? `${agent.firstName} ${agent.lastName}` : undefined;

      const tz = tenantSettings.timezone || 'America/Chicago';
      const tourDateStr = tourStart.toLocaleString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit', timeZone: tz, timeZoneName: 'short',
      });

      const notificationResults = { prospectEmail: false, prospectSms: false, agentEmail: false, agentSms: false };

      try {
        const emailSent = await sendBookingConfirmation({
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
        });
        notificationResults.prospectEmail = emailSent;
        if (emailSent) {
          console.log(`[NOTIFICATION] Prospect email sent to ${prospectEmail}`);
        } else {
          console.error(`[NOTIFICATION ERROR] Prospect email to ${prospectEmail} was rejected by email service`);
        }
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
          const agentEmailSent = await sendAgentTourNotification({
            agentName: `${agent.firstName} ${agent.lastName}`,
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
          });
          notificationResults.agentEmail = agentEmailSent;
          if (agentEmailSent) {
            console.log(`[NOTIFICATION] Agent email sent to ${agent.email}`);
          } else {
            console.error(`[NOTIFICATION ERROR] Agent email to ${agent.email} was rejected by email service`);
          }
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
        success: true,
        bookingId: bookingResult.bookingId,
        conversationId: conversation.id,
        prospectId,
        agentName: agentName || "A leasing agent will be assigned",
        tourTime: { start: tourStart.toISOString(), end: tourEnd.toISOString() },
        propertyName: property.name,
        propertyAddress: property.address,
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

      // SOFT_LOCKED included for backward compatibility with bookings made before direct booking migration
      const activeStates = ["SOFT_LOCKED", "CONFIRMED_PENDING_PMS", "CONFIRMING", "SYNCED"];
      if (!activeStates.includes(conversation.currentState)) {
        return JSON.stringify({ error: `This booking is in state '${conversation.currentState}' and cannot be cancelled.` });
      }

      // Legacy: clean up any soft locks from pre-direct-booking flows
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

// Multi-turn conversation loop: sends user message to GPT-4o, executes any tool calls,
// then re-prompts until GPT produces a final text response (up to MAX_ITERATIONS rounds).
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
  const tools = buildToolsFromHandler(tenantSettings);

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    ...history.map(m => ({ role: m.role as "user" | "assistant", content: m.content })),
  ];

  let result: ChatResult = { reply: "" };

  try {
    let response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages,
      tools,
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
          toolResult = await executeToolCall(tc.function.name, toolArgs, session.tenantId);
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
        tools,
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
