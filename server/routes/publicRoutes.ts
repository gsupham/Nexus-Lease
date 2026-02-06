import { Router, Request, Response } from "express";
import { storage } from "../storage";
import { sendSuccess, sendNotFound, sendError, sendValidationError, asyncHandler, formatZodErrors } from "../lib/apiHelpers";
import { z } from "zod";
import { DEFAULT_TENANT_ID } from "../services/mockDataService";
import { availabilityEngine } from "../services/availabilityEngine";
import { startChatSession, processChatMessage } from "../services/chatToolsService";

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
  const properties = await storage.getPublishedProperties(tenantId);
  
  const publicProperties = await Promise.all(properties.map(async p => {
    const units = await storage.getPublishedUnitsForProperty(p.id);
    const vacantCount = units.filter(u => u.status === "Vacant").length;
    return {
      id: p.id,
      name: p.name,
      address: p.address,
      headline: p.headline,
      publicDescription: p.publicDescription,
      photos: p.photos || [],
      vacantCount,
      totalUnits: units.length,
    };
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
  
  const publicProperty = {
    id: property.id,
    name: property.name,
    address: property.address,
    timezone: property.timezone,
    headline: property.headline,
    publicDescription: property.publicDescription,
    photos: property.photos || [],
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

const availabilityQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

router.get("/units/:id/availability", asyncHandler(async (req: Request, res: Response) => {
  const unitId = req.params.id as string;
  const unit = await storage.getPublishedUnitById(unitId);
  if (!unit) {
    return sendNotFound(res, "Unit");
  }
  
  const query = availabilityQuerySchema.parse(req.query);
  
  const startTime = query.startDate ? new Date(query.startDate) : new Date();
  const endTime = query.endDate ? new Date(query.endDate) : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  
  const availability = await storage.getPublicAvailabilityForUnit(unit.id, startTime, endTime);
  
  const publicSlots = availability.map(slot => ({
    id: slot.id,
    startTimeUtc: slot.startTimeUtc,
    endTimeUtc: slot.endTimeUtc,
  }));
  
  sendSuccess(res, publicSlots);
}));

const bookTourSchema = z.object({
  slotId: z.string().min(1, "Please select a time slot"),
  prospectName: z.string().min(1, "Name is required"),
  prospectPhone: z.string().min(1, "Phone number is required"),
  prospectEmail: z.string().email("Valid email is required"),
});

router.post("/units/:id/book-tour", asyncHandler(async (req: Request, res: Response) => {
  const unitId = req.params.id as string;
  const unit = await storage.getPublishedUnitById(unitId);
  if (!unit) {
    return sendNotFound(res, "Unit");
  }

  const parsed = bookTourSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendValidationError(res, formatZodErrors(parsed.error));
  }

  const { slotId, prospectName, prospectPhone, prospectEmail } = parsed.data;

  const slot = await storage.getAvailabilityEntryById(slotId);
  if (!slot) {
    return sendError(res, "Selected time slot is no longer available", 400);
  }

  if (slot.unitId !== unitId) {
    return sendError(res, "Invalid time slot for this unit", 400);
  }

  if (slot.status !== "AVAILABLE") {
    return sendError(res, "This time slot has already been reserved", 409);
  }

  const prospectId = `prospect_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  const lockResult = await availabilityEngine.requestSoftLock(
    unit.tenantId,
    prospectId,
    unitId,
    new Date(slot.startTimeUtc),
    new Date(slot.endTimeUtc),
  );

  if (!lockResult.success) {
    return sendError(res, lockResult.reason || "Unable to reserve this time slot", 409);
  }

  await storage.createOrUpdateLeadConversation({
    tenantId: unit.tenantId,
    prospectId,
    prospectName,
    prospectPhone,
    prospectEmail,
    source: "WALK_IN",
    currentState: "SOFT_LOCKED",
    activeUnitId: unitId,
  });

  sendSuccess(res, {
    success: true,
    lockId: lockResult.lockId,
    expiresAt: lockResult.expiresAt,
    message: `Tour scheduled! Your appointment is held for 10 minutes while we confirm.`,
  }, 201);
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
    return sendValidationError(res, formatZodErrors(parsed.error) as any);
  }

  const { sessionId, message } = parsed.data;
  const result = await processChatMessage(sessionId, message);
  sendSuccess(res, result);
}));

export default router;
