import { Router, Request, Response } from "express";
import { storage } from "../storage";
import { sendSuccess, sendNotFound, sendError, sendValidationError, asyncHandler, formatZodErrors } from "../lib/apiHelpers";
import { z } from "zod";
import { DEFAULT_TENANT_ID } from "../services/mockDataService";
import { startChatSession, processChatMessage } from "../services/chatToolsService";
import { insertContactSubmissionSchema } from "@shared/schema";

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

export default router;
