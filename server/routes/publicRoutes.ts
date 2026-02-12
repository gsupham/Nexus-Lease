import { Router, Request, Response } from "express";
import { storage } from "../storage";
import { sendSuccess, sendNotFound, sendError, sendValidationError, asyncHandler, formatZodErrors } from "../lib/apiHelpers";
import { z } from "zod";
import { DEFAULT_TENANT_ID } from "../services/mockDataService";
import { startChatSession, processChatMessage } from "../services/chatToolsService";
import { insertContactSubmissionSchema } from "@shared/schema";
import { availabilityEngine } from "../services/availabilityEngine";
import { sendBookingConfirmation, sendAgentTourNotification, type UnitAvailabilitySummary } from "../services/emailService";
import { sendSMS } from "../services/twilioClient";
import { generateIcsContent } from "../services/icsGenerator";

// ============================================================================
// PUBLIC ROUTES — Unauthenticated endpoints for the prospect-facing portal
// ============================================================================
// These routes serve the public property portal and AI chatbot. No admin auth
// required. Properties and units are read-only views. Tour scheduling happens
// exclusively through the chat endpoints (AI-first design).
//
// The unit detail endpoint (/units/:id) is read-only — it shows unit info but
// does NOT have booking forms. Instead, the unit page prompts users to open
// the chatbot to schedule a tour.
// ============================================================================

const router = Router();

router.get("/site-config", asyncHandler(async (req: Request, res: Response) => {
  const tenantId = (req.query.tenantId as string) || DEFAULT_TENANT_ID;
  const tenant = await storage.getTenant(tenantId);
  if (!tenant) {
    return sendNotFound(res, "Tenant");
  }
  sendSuccess(res, {
    template: tenant.publicTemplate,
    tenantName: tenant.name,
  });
}));

router.get("/properties", asyncHandler(async (req: Request, res: Response) => {
  const tenantId = (req.query.tenantId as string) || DEFAULT_TENANT_ID;
  const propertiesWithCounts = await storage.getPropertyWithVacancyCounts(tenantId);
  
  const publicProperties = propertiesWithCounts
    .filter(p => p.isPublished === "true")
    .map(p => ({
      id: p.id,
      name: p.name,
      address: p.address,
      headline: p.headline,
      publicDescription: p.publicDescription,
      photos: p.photos || [],
      vacantCount: p.vacantCount,
      totalUnits: p.totalCount,
    }));
  
  sendSuccess(res, publicProperties);
}));

router.get("/properties/:id", asyncHandler(async (req: Request, res: Response) => {
  const propertyId = req.params.id as string;
  const property = await storage.getPublishedPropertyById(propertyId);
  if (!property) {
    return sendNotFound(res, "Property");
  }
  
  const units = await storage.getPublishedUnitsForProperty(property.id);
  const allAgents = await storage.getAgents(property.tenantId, property.id);
  
  const publicProperty = {
    id: property.id,
    name: property.name,
    address: property.address,
    timezone: property.timezone,
    headline: property.headline,
    publicDescription: property.publicDescription,
    photos: property.photos || [],
    agents: allAgents.map(a => ({
      id: a.id,
      name: `${a.firstName} ${a.lastName}`,
      role: a.role,
    })),
    units: units.map(u => ({
      id: u.id,
      unitNumber: u.unitNumber,
      bedrooms: u.bedrooms,
      bathrooms: u.bathrooms,
      sqft: u.sqft,
      currentRent: u.currentRent,
      headline: u.headline,
      photos: u.photos || [],
      status: u.status,
    })),
  };
  
  sendSuccess(res, publicProperty);
}));

router.get("/units/:id", asyncHandler(async (req: Request, res: Response) => {
  const unitId = req.params.id as string;
  const unit = await storage.getPublishedUnitById(unitId);
  if (!unit) {
    return sendNotFound(res, "Unit");
  }
  
  const property = await storage.getPublishedPropertyById(unit.propertyId);
  
  const publicUnit = {
    id: unit.id,
    unitNumber: unit.unitNumber,
    bedrooms: unit.bedrooms,
    bathrooms: unit.bathrooms,
    sqft: unit.sqft,
    currentRent: unit.currentRent,
    floorPlan: unit.floorPlan,
    amenities: unit.amenities || [],
    headline: unit.headline,
    publicDescription: unit.publicDescription,
    photos: unit.photos || [],
    virtualTourUrl: unit.virtualTourUrl,
    status: unit.status,
    property: property ? {
      id: property.id,
      name: property.name,
      address: property.address,
      timezone: property.timezone,
    } : null,
  };
  
  sendSuccess(res, publicUnit);
}));

router.post("/chat/start", asyncHandler(async (req: Request, res: Response) => {
  const tenantId = (req.body.tenantId as string) || DEFAULT_TENANT_ID;
  const result = await startChatSession(tenantId);
  sendSuccess(res, result, 201);
}));

const chatMessageSchema = z.object({
  sessionId: z.string().min(1, "Session ID is required"),
  message: z.string().min(1, "Message is required").max(2000, "Message too long"),
});

router.post("/chat/message", asyncHandler(async (req: Request, res: Response) => {
  const parsed = chatMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendValidationError(res, formatZodErrors(parsed.error.errors));
  }

  const { sessionId, message } = parsed.data;
  const result = await processChatMessage(sessionId, message);
  sendSuccess(res, result);
}));

router.post("/contact", asyncHandler(async (req: Request, res: Response) => {
  const parsed = insertContactSubmissionSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendValidationError(res, formatZodErrors(parsed.error.errors));
  }

  const submission = await storage.createContactSubmission(parsed.data);
  sendSuccess(res, { id: submission.id });
}));

router.get("/properties/:id/availability", asyncHandler(async (req: Request, res: Response) => {
  const propertyId = req.params.id as string;
  const date = req.query.date as string | undefined;
  const property = await storage.getPublishedPropertyById(propertyId);
  if (!property) {
    return sendNotFound(res, "Property");
  }

  if (date) {
    const slots = await availabilityEngine.getSlotsForDate(property.tenantId, property.id, date);
    sendSuccess(res, {
      propertyId: property.id,
      propertyName: property.name,
      requestedDate: date,
      slots: slots.map(s => ({
        startTime: s.startTime.toISOString(),
        endTime: s.endTime.toISOString(),
        agentId: s.agentId || null,
      })),
    });
  } else {
    const summary = await availabilityEngine.getAvailabilitySummary(property.tenantId, property.id);
    sendSuccess(res, {
      propertyId: property.id,
      propertyName: property.name,
      ...summary,
    });
  }
}));

const bookTourSchema = z.object({
  propertyId: z.string().min(1),
  startTime: z.string().min(1),
  prospectName: z.string().min(1, "Name is required"),
  prospectEmail: z.string().email("Valid email is required"),
  prospectPhone: z.string().optional(),
  preferredBedrooms: z.number().optional(),
  preferredBathrooms: z.number().optional(),
  preferredBudget: z.number().optional(),
});

router.post("/properties/:id/book-tour", asyncHandler(async (req: Request, res: Response) => {
  const propertyId = req.params.id as string;
  const property = await storage.getPublishedPropertyById(propertyId);
  if (!property) {
    return sendNotFound(res, "Property");
  }

  const parsed = bookTourSchema.safeParse({ ...req.body, propertyId });
  if (!parsed.success) {
    return sendValidationError(res, formatZodErrors(parsed.error.errors));
  }

  const { startTime: startTimeStr, prospectName, prospectEmail, prospectPhone,
    preferredBedrooms, preferredBudget } = parsed.data;

  const tourStart = new Date(startTimeStr);
  if (isNaN(tourStart.getTime())) {
    return sendError(res, "Invalid start time format", 400);
  }
  const tourEnd = new Date(tourStart.getTime() + 60 * 60 * 1000);

  const prospectId = `prospect_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  const bookingResult = await availabilityEngine.createDirectBooking(
    property.tenantId, prospectId, property.id, tourStart, tourEnd
  );

  if (!bookingResult.success) {
    return sendError(res, bookingResult.reason || "This time slot is no longer available", 409);
  }

  await storage.createOrUpdateLeadConversation({
    tenantId: property.tenantId, prospectId, prospectName, prospectPhone: prospectPhone || "", prospectEmail,
    source: "WEBSITE_CHAT", currentState: "CONFIRMING",
    activePropertyId: property.id, activeUnitId: null,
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

  const allUnits = await storage.getPublishedUnitsForProperty(property.id);
  const bedroomTypes = new Map<number, boolean>();
  for (const u of allUnits) {
    const beds = u.bedrooms;
    if (!bedroomTypes.has(beds)) {
      bedroomTypes.set(beds, false);
    }
    if (u.status === "Vacant") {
      bedroomTypes.set(beds, true);
    }
  }
  const unitAvailability: UnitAvailabilitySummary[] = Array.from(bedroomTypes.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([beds, available]) => ({
      bedroomLabel: beds === 0 ? "Studios" : `${beds}-Bedroom`,
      available,
    }));

  const allAmenities = new Set<string>();
  for (const u of allUnits) {
    if (u.amenities) {
      for (const a of u.amenities) allAmenities.add(a);
    }
  }

  const icsContent = generateIcsContent({
    summary: `Property Tour - ${property.name}`,
    description: `Tour at ${property.name}${agentName ? ` with ${agentName}` : ''}. Address: ${property.address || 'TBD'}`,
    location: property.address || '',
    startTime: tourStart,
    endTime: tourEnd,
    organizerName: tenant?.name,
  });

  try {
    const emailSent = await sendBookingConfirmation({
      prospectName, prospectEmail, propertyName: property.name,
      propertyAddress: property.address, tourStart, tourEnd, agentName,
      propertyDescription: property.publicDescription || undefined,
      propertyAmenities: allAmenities.size > 0 ? Array.from(allAmenities) : undefined,
      unitAvailability,
      icsContent,
      tenantName: tenant?.name, tenantFromEmail: tenantSettings.fromEmail || undefined,
      tenantReplyToEmail: tenantSettings.replyToEmail || undefined, tenantTimezone: tz,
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

  if (prospectPhone) {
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
  }

  if (agent?.email) {
    try {
      const agentEmailSent = await sendAgentTourNotification({
        agentName: `${agent.firstName} ${agent.lastName}`, agentEmail: agent.email, prospectName, prospectPhone: prospectPhone || "", prospectEmail,
        propertyName: property.name, propertyAddress: property.address, tourStart, tourEnd,
        preferredBedrooms: preferredBedrooms || null, preferredBudget: preferredBudget || null,
        tenantName: tenant?.name, tenantFromEmail: tenantSettings.fromEmail || undefined, tenantTimezone: tz,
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
          `New tour booked: ${prospectName} at ${property.name} on ${tourDateStr}. Looking for: ${preferredBedrooms ? preferredBedrooms + 'BR' : 'any'}${preferredBudget ? ', $' + preferredBudget + '/mo budget' : ''}.${prospectPhone ? ' Phone: ' + prospectPhone + '.' : ''} Email: ${prospectEmail}`
        );
        notificationResults.agentSms = true;
      } catch (err: any) {
        console.error(`[NOTIFICATION ERROR] Agent SMS to ${agent.phone} failed:`, err?.message || err);
      }
    }
  }

  console.log(`[NOTIFICATION] Direct booking summary for ${bookingResult.bookingId}:`, JSON.stringify(notificationResults));

  sendSuccess(res, {
    success: true,
    bookingId: bookingResult.bookingId,
    agentName: agentName || "A leasing agent will be assigned",
    tourTime: { start: tourStart.toISOString(), end: tourEnd.toISOString() },
    propertyName: property.name,
    notifications: notificationResults,
  }, 201);
}));

export default router;
