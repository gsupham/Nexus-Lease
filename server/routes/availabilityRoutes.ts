import { Router } from "express";
import { storage } from "../storage";
import { requireTenant, getTenantId } from "../middleware/tenantMiddleware";
import { availabilityEngine } from "../services/availabilityEngine";
import { sendSuccess, sendError, sendValidationError, asyncHandler, formatZodErrors } from "../lib/apiHelpers";
import { z } from "zod";

const router = Router();

const checkAvailabilitySchema = z.object({
  propertyId: z.string(),
  startTimeUtc: z.string().transform(s => new Date(s)),
  endTimeUtc: z.string().transform(s => new Date(s)),
});

const requestSoftLockSchema = z.object({
  prospectId: z.string(),
  propertyId: z.string(),
  startTimeUtc: z.string().transform(s => new Date(s)),
  endTimeUtc: z.string().transform(s => new Date(s)),
});

const manualBookingSchema = z.object({
  propertyId: z.string(),
  unitId: z.string().optional(),
  startTimeUtc: z.string().transform(s => new Date(s)),
  endTimeUtc: z.string().transform(s => new Date(s)),
  prospectName: z.string().min(1, "Prospect name is required"),
  prospectPhone: z.string().min(1, "Prospect phone is required"),
  prospectEmail: z.string().optional(),
  assignedAgentId: z.string().optional(),
});

const createManualBlockSchema = z.object({
  propertyId: z.string(),
  startTimeUtc: z.string().transform(s => new Date(s)),
  endTimeUtc: z.string().transform(s => new Date(s)),
  reason: z.string(),
});

const createSlotSchema = z.object({
  propertyId: z.string(),
  agentId: z.string().optional(),
  startTimeUtc: z.string().transform(s => new Date(s)),
  endTimeUtc: z.string().transform(s => new Date(s)),
});

router.post("/availability/check", requireTenant, asyncHandler(async (req, res) => {
  const parsed = checkAvailabilitySchema.safeParse(req.body);
  if (!parsed.success) {
    return sendValidationError(res, formatZodErrors(parsed.error.errors));
  }
  const { propertyId, startTimeUtc, endTimeUtc } = parsed.data;
  const tenantId = getTenantId(req);
  const result = await availabilityEngine.checkPropertyAvailability(tenantId, propertyId, startTimeUtc, endTimeUtc);
  sendSuccess(res, result);
}));

router.post("/availability/soft-lock", requireTenant, asyncHandler(async (req, res) => {
  const parsed = requestSoftLockSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendValidationError(res, formatZodErrors(parsed.error.errors));
  }
  const { prospectId, propertyId, startTimeUtc, endTimeUtc } = parsed.data;
  const tenantId = getTenantId(req);
  const result = await availabilityEngine.createDirectBooking(tenantId, prospectId, propertyId, startTimeUtc, endTimeUtc);
  sendSuccess(res, result);
}));

router.post("/availability/manual-book", requireTenant, asyncHandler(async (req, res) => {
  const parsed = manualBookingSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendValidationError(res, formatZodErrors(parsed.error.errors));
  }
  const { propertyId, unitId, startTimeUtc, endTimeUtc, prospectName, prospectPhone, prospectEmail, assignedAgentId } = parsed.data;
  
  const prospectId = `manual-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  const tenantId = getTenantId(req);
  
  const bookingResult = await availabilityEngine.createDirectBooking(tenantId, prospectId, propertyId, startTimeUtc, endTimeUtc);
  
  if (!bookingResult.success) {
    return sendError(res, bookingResult.reason || "Time slot not available");
  }
  
  await storage.createOrUpdateLeadConversation({
    tenantId,
    prospectId,
    prospectName,
    prospectPhone,
    prospectEmail: prospectEmail || null,
    source: "WALK_IN",
    currentState: "CONFIRMING",
    activePropertyId: propertyId,
    activeUnitId: unitId || null,
    assignedAgentId: assignedAgentId || null,
    lastSlotOfferedId: bookingResult.bookingId || null,
  });
  
  sendSuccess(res, { 
    success: true, 
    prospectId, 
    bookingId: bookingResult.bookingId,
    agentName: bookingResult.agentName,
  }, 201);
}));

router.post("/admin/manual-block", requireTenant, asyncHandler(async (req, res) => {
  const parsed = createManualBlockSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendValidationError(res, formatZodErrors(parsed.error.errors));
  }
  const { propertyId, startTimeUtc, endTimeUtc, reason } = parsed.data;
  const tenantId = getTenantId(req);
  await availabilityEngine.createManualBlock(tenantId, propertyId, startTimeUtc, endTimeUtc, reason);
  sendSuccess(res, { success: true });
}));

router.post("/availability/slots", requireTenant, asyncHandler(async (req, res) => {
  const parsed = createSlotSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendValidationError(res, formatZodErrors(parsed.error.errors));
  }
  const { propertyId, agentId, startTimeUtc, endTimeUtc } = parsed.data;
  const tenantId = getTenantId(req);
  const entry = await storage.createAvailabilityEntry({
    tenantId,
    propertyId,
    agentId: agentId || null,
    unitId: null,
    startTimeUtc,
    endTimeUtc,
    status: "AVAILABLE",
    source: "AGENT_CREATED",
    lockExpiresAt: null,
  });
  sendSuccess(res, entry, 201);
}));

export default router;
