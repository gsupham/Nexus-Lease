import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { seedMockData, simulateInboundLead, simulateRandomPMSUpdate } from "./services/mockDataService";
import { availabilityEngine } from "./services/availabilityEngine";
import { writeBackQueue } from "./services/pmsAdapter";
import { bookingService } from "./services/bookingService";
import { registerSmsRoutes } from "./routes/smsRoutes";
import authRoutes from "./routes/authRoutes";
import publicRoutes from "./routes/publicRoutes";
import { setupAuth } from "./services/authService";
import { getHealthStatus } from "./services/healthService";
import { getAllMetrics } from "./services/metricsService";
import { requireTenant } from "./middleware/tenantMiddleware";
import { registerObjectStorageRoutes } from "./replit_integrations/object_storage";
import { z } from "zod";
import { sendSuccess, sendNotFound, sendServerError, sendValidationError, sendError, validateBody, asyncHandler, formatZodErrors } from "./lib/apiHelpers";

let dataSeeded = false;

function getTenantId(req: Request): string {
  if (!req.tenant?.tenantId) {
    throw new Error("Tenant context required");
  }
  return req.tenant.tenantId;
}

const updateUnitAgentSchema = z.object({
  agentId: z.string().nullable().optional(),
});

const updatePhotosSchema = z.object({
  photos: z.array(z.string()),
});

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  setupAuth(app);
  app.use("/api/auth", authRoutes);
  app.use("/api/public", publicRoutes);
  
  registerObjectStorageRoutes(app);
  registerSmsRoutes(app);
  
  app.post("/api/seed", asyncHandler(async (req, res) => {
    if (dataSeeded) {
      return sendSuccess(res, { message: "Data already seeded" });
    }
    await seedMockData();
    dataSeeded = true;
    sendSuccess(res, { message: "Mock data seeded successfully" });
  }));

  app.get("/api/tenant/template", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const tenant = await storage.getTenant(tenantId);
    if (!tenant) {
      return sendNotFound(res, "Tenant");
    }
    sendSuccess(res, { template: tenant.publicTemplate });
  }));

  app.patch("/api/tenant/template", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const schema = z.object({ template: z.enum(["modern", "classic", "minimal"]) });
    const validation = validateBody(schema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const tenant = await storage.updateTenantTemplate(tenantId, validation.data.template);
    if (!tenant) {
      return sendNotFound(res, "Tenant");
    }
    sendSuccess(res, { template: tenant.publicTemplate });
  }));

  app.get("/api/properties", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const properties = await storage.getPropertyWithVacancyCounts(tenantId);
    sendSuccess(res, properties);
  }));

  app.get("/api/properties/:id", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const property = await storage.getProperty(tenantId, req.params.id);
    if (!property) {
      return sendNotFound(res, "Property");
    }
    sendSuccess(res, property);
  }));

  app.get("/api/units", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const propertyId = req.query.propertyId as string | undefined;
    const units = await storage.getUnits(tenantId, propertyId);
    sendSuccess(res, units);
  }));

  app.get("/api/units/:id", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const unit = await storage.getUnit(tenantId, req.params.id);
    if (!unit) {
      return sendNotFound(res, "Unit");
    }
    sendSuccess(res, unit);
  }));

  app.patch("/api/units/:id/agent", requireTenant, asyncHandler(async (req, res) => {
    const validation = validateBody(updateUnitAgentSchema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const unit = await storage.updateUnitAgent(req.params.id, validation.data.agentId || null);
    if (!unit) {
      return sendNotFound(res, "Unit");
    }
    sendSuccess(res, unit);
  }));

  app.patch("/api/properties/:id/photos", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const validation = validateBody(updatePhotosSchema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const property = await storage.updatePropertyPhotos(tenantId, req.params.id, validation.data.photos);
    if (!property) {
      return sendNotFound(res, "Property");
    }
    sendSuccess(res, property);
  }));

  const updateDetailsSchema = z.object({
    headline: z.string().nullable().optional(),
    publicDescription: z.string().nullable().optional(),
  });

  app.patch("/api/properties/:id/details", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const validation = validateBody(updateDetailsSchema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const property = await storage.updatePropertyDetails(tenantId, req.params.id, validation.data);
    if (!property) {
      return sendNotFound(res, "Property");
    }
    sendSuccess(res, property);
  }));

  app.patch("/api/units/:id/photos", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const validation = validateBody(updatePhotosSchema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const unit = await storage.updateUnitPhotos(tenantId, req.params.id, validation.data.photos);
    if (!unit) {
      return sendNotFound(res, "Unit");
    }
    sendSuccess(res, unit);
  }));

  app.patch("/api/units/:id/details", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const validation = validateBody(updateDetailsSchema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const unit = await storage.updateUnitDetails(tenantId, req.params.id, validation.data);
    if (!unit) {
      return sendNotFound(res, "Unit");
    }
    sendSuccess(res, unit);
  }));

  app.patch("/api/properties/:id/publish", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const { isPublished } = req.body;
    if (isPublished !== "true" && isPublished !== "false") {
      return sendError(res, "isPublished must be 'true' or 'false'", 400);
    }
    const property = await storage.togglePropertyPublished(tenantId, req.params.id, isPublished);
    if (!property) {
      return sendNotFound(res, "Property");
    }

    if (isPublished === "true") {
      const units = await storage.getUnits(tenantId, req.params.id);
      for (const unit of units) {
        await storage.toggleUnitPublished(tenantId, unit.id, "true");
      }
    }

    sendSuccess(res, property);
  }));

  app.patch("/api/units/:id/publish", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const { isPublished } = req.body;
    if (isPublished !== "true" && isPublished !== "false") {
      return sendError(res, "isPublished must be 'true' or 'false'", 400);
    }
    const unit = await storage.toggleUnitPublished(tenantId, req.params.id, isPublished);
    if (!unit) {
      return sendNotFound(res, "Unit");
    }
    sendSuccess(res, unit);
  }));

  app.get("/api/agents", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const propertyId = req.query.propertyId as string | undefined;
    const agents = await storage.getAgents(tenantId, propertyId);
    sendSuccess(res, agents);
  }));

  app.get("/api/agents/:id", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const agent = await storage.getAgent(tenantId, req.params.id);
    if (!agent) {
      return sendNotFound(res, "Agent");
    }
    sendSuccess(res, agent);
  }));

  const createAgentSchema = z.object({
    firstName: z.string().min(1, "First name is required"),
    lastName: z.string().min(1, "Last name is required"),
    email: z.string().email("Valid email is required"),
    phone: z.string().nullable().optional(),
    role: z.enum(["ADMIN", "MANAGER", "AGENT"]).optional().default("AGENT"),
  });

  app.post("/api/agents", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const validation = validateBody(createAgentSchema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const agent = await storage.createAgent({
      tenantId,
      firstName: validation.data.firstName,
      lastName: validation.data.lastName,
      email: validation.data.email,
      phone: validation.data.phone || null,
      role: validation.data.role,
    });
    sendSuccess(res, agent, 201);
  }));

  const updateAgentSchema = z.object({
    firstName: z.string().min(1).optional(),
    lastName: z.string().min(1).optional(),
    email: z.string().email().optional(),
    phone: z.string().nullable().optional(),
    role: z.enum(["ADMIN", "MANAGER", "AGENT"]).optional(),
  });

  app.patch("/api/agents/:id", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const validation = validateBody(updateAgentSchema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const agent = await storage.updateAgent(tenantId, req.params.id, validation.data);
    if (!agent) {
      return sendNotFound(res, "Agent");
    }
    sendSuccess(res, agent);
  }));

  app.delete("/api/agents/:id", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const deleted = await storage.deleteAgent(tenantId, req.params.id);
    if (!deleted) {
      return sendNotFound(res, "Agent");
    }
    sendSuccess(res, { success: true });
  }));

  const updateScheduleSchema = z.object({
    workSchedule: z.record(z.object({
      start: z.string(),
      end: z.string(),
      enabled: z.boolean(),
    })),
  });

  app.patch("/api/agents/:id/schedule", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const validation = validateBody(updateScheduleSchema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const agent = await storage.updateAgentSchedule(tenantId, req.params.id, validation.data.workSchedule);
    if (!agent) {
      return sendNotFound(res, "Agent");
    }
    sendSuccess(res, agent);
  }));

  app.get("/api/agents/:id/properties", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const assignments = await storage.getAgentPropertyAssignments(tenantId, req.params.id);
    sendSuccess(res, assignments);
  }));

  const assignPropertySchema = z.object({
    propertyId: z.string().min(1, "Property ID is required"),
  });

  app.post("/api/agents/:id/properties", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const validation = validateBody(assignPropertySchema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const assignment = await storage.assignAgentToProperty({
      tenantId,
      agentId: req.params.id,
      propertyId: validation.data.propertyId,
    });
    sendSuccess(res, assignment, 201);
  }));

  app.delete("/api/agents/:id/properties/:propertyId", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const removed = await storage.unassignAgentFromProperty(tenantId, req.params.id, req.params.propertyId);
    if (!removed) {
      return sendNotFound(res, "Assignment");
    }
    sendSuccess(res, { success: true });
  }));

  app.get("/api/soft-locks", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const slotId = req.query.slotId as string | undefined;
    const locks = await storage.getSoftLocks(tenantId, slotId);
    sendSuccess(res, locks);
  }));

  // --- CALENDAR ENDPOINTS ---
  // Calendar data is property-centric. The tenant-level calendar aggregates
  // all properties, while the property-level calendar shows agent bookings
  // for a single property. Both include active soft locks as "negotiations".
  app.get("/api/calendar/tenant", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const startTime = req.query.startTime ? new Date(req.query.startTime as string) : new Date();
    const endTime = req.query.endTime ? new Date(req.query.endTime as string) : new Date(startTime.getTime() + 30 * 24 * 60 * 60 * 1000);

    await availabilityEngine.expireSoftLocks();

    const availability = await storage.getAvailabilityForTenant(tenantId, startTime, endTime);
    const allSoftLocks = await storage.getSoftLocks(tenantId);
    const now = new Date();
    const activeSoftLocks = allSoftLocks.filter(lock => new Date(lock.expiresAt) > now);

    const negotiations = activeSoftLocks
      .map(lock => {
        const slot = availability.find(a => a.id === lock.slotId);
        if (!slot) return null;
        return {
          id: lock.id,
          slotId: lock.slotId,
          prospectId: lock.prospectId,
          unitId: slot.unitId,
          startTimeUtc: slot.startTimeUtc.toISOString(),
          expiresAtUtc: lock.expiresAt.toISOString(),
          status: "SOFT_LOCK",
        };
      })
      .filter(Boolean);

    sendSuccess(res, { availability, negotiations });
  }));

  app.get("/api/calendar/property/:propertyId", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const { propertyId } = req.params;
    const startTime = req.query.startTime ? new Date(req.query.startTime as string) : new Date();
    const endTime = req.query.endTime ? new Date(req.query.endTime as string) : new Date(startTime.getTime() + 30 * 24 * 60 * 60 * 1000);

    await availabilityEngine.expireSoftLocks();

    const availability = await storage.getAvailabilityForProperty(tenantId, propertyId, startTime, endTime);
    const allSoftLocks = await storage.getSoftLocks(tenantId);
    const now = new Date();
    const activeSoftLocks = allSoftLocks.filter(lock => new Date(lock.expiresAt) > now);

    const negotiations = activeSoftLocks
      .map(lock => {
        const slot = availability.find(a => a.id === lock.slotId);
        if (!slot) return null;
        return {
          id: lock.id,
          slotId: lock.slotId,
          prospectId: lock.prospectId,
          unitId: slot.unitId,
          startTimeUtc: slot.startTimeUtc.toISOString(),
          expiresAtUtc: lock.expiresAt.toISOString(),
          status: "SOFT_LOCK",
        };
      })
      .filter(Boolean);

    sendSuccess(res, { availability, negotiations });
  }));

  app.get("/api/calendar/property/:propertyId", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const { propertyId } = req.params;
    const startTime = req.query.startTime ? new Date(req.query.startTime as string) : new Date();
    const endTime = req.query.endTime ? new Date(req.query.endTime as string) : new Date(startTime.getTime() + 30 * 24 * 60 * 60 * 1000);
    
    await availabilityEngine.expireSoftLocks();
    
    const availability = await storage.getBookedSlotsForProperty(tenantId, propertyId, startTime, endTime);
    const allSoftLocks = await storage.getSoftLocks(tenantId);
    const now = new Date();
    const softLocks = allSoftLocks.filter(lock => new Date(lock.expiresAt) > now);
    
    const negotiations = softLocks
      .map(lock => {
        const slot = availability.find(a => a.id === lock.slotId);
        if (!slot) return null;
        return {
          id: lock.id,
          slotId: lock.slotId,
          prospectId: lock.prospectId,
          propertyId,
          agentId: slot.agentId,
          startTimeUtc: slot.startTimeUtc.toISOString(),
          expiresAtUtc: lock.expiresAt.toISOString(),
          status: "SOFT_LOCK",
        };
      })
      .filter(Boolean);
    
    sendSuccess(res, { availability, softLocks, negotiations });
  }));

  const checkAvailabilitySchema = z.object({
    propertyId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
  });

  app.post("/api/availability/check", requireTenant, asyncHandler(async (req, res) => {
    const parsed = checkAvailabilitySchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }
    const { propertyId, startTimeUtc, endTimeUtc } = parsed.data;
    const tenantId = getTenantId(req);
    const result = await availabilityEngine.checkPropertyAvailability(tenantId, propertyId, startTimeUtc, endTimeUtc);
    sendSuccess(res, result);
  }));

  const requestSoftLockSchema = z.object({
    prospectId: z.string(),
    propertyId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
  });

  app.post("/api/availability/soft-lock", requireTenant, asyncHandler(async (req, res) => {
    const parsed = requestSoftLockSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }
    const { prospectId, propertyId, startTimeUtc, endTimeUtc } = parsed.data;
    const tenantId = getTenantId(req);
    const result = await availabilityEngine.requestPropertySoftLock(tenantId, prospectId, propertyId, startTimeUtc, endTimeUtc);
    sendSuccess(res, result);
  }));

  // Manual booking accepts propertyId (required) and unitId (optional).
  // unitId is retained as an optional field for admin workflows where they
  // might want to note which specific unit the prospect is interested in,
  // but the booking itself is property-level with an assigned agent.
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

  app.post("/api/availability/manual-book", requireTenant, asyncHandler(async (req, res) => {
    const parsed = manualBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }
    const { propertyId, unitId, startTimeUtc, endTimeUtc, prospectName, prospectPhone, prospectEmail, assignedAgentId } = parsed.data;
    
    const prospectId = `manual-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const tenantId = getTenantId(req);
    
    const softLockResult = await availabilityEngine.requestPropertySoftLock(tenantId, prospectId, propertyId, startTimeUtc, endTimeUtc);
    
    if (!softLockResult.success) {
      return sendError(res, softLockResult.reason || "Time slot not available");
    }
    
    await storage.createOrUpdateLeadConversation({
      tenantId,
      prospectId,
      prospectName,
      prospectPhone,
      prospectEmail: prospectEmail || null,
      source: "WALK_IN",
      currentState: "SOFT_LOCKED",
      activePropertyId: propertyId,
      activeUnitId: unitId || null,
      assignedAgentId: assignedAgentId || null,
    });
    
    sendSuccess(res, { 
      success: true, 
      prospectId, 
      softLockId: softLockResult.lockId,
      expiresAt: softLockResult.expiresAt
    }, 201);
  }));

  app.delete("/api/availability/soft-lock/:lockId", requireTenant, asyncHandler(async (req, res) => {
    const { lockId } = req.params;
    const success = await availabilityEngine.breakSoftLock(lockId);
    sendSuccess(res, { success });
  }));

  const confirmBookingSchema = z.object({
    softLockId: z.string(),
    prospectId: z.string(),
    prospectName: z.string().optional(),
    prospectPhone: z.string().optional(),
    notes: z.string().optional(),
  });

  app.post("/api/availability/confirm", requireTenant, asyncHandler(async (req, res) => {
    const validation = validateBody(confirmBookingSchema, req.body);
    if (!validation.success) {
      return sendValidationError(res, validation.errors);
    }
    const result = await bookingService.confirmBooking(validation.data);
    if (!result.success) {
      return sendError(res, result.reason || "Failed to confirm booking");
    }
    sendSuccess(res, result);
  }));

  const createManualBlockSchema = z.object({
    propertyId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
    reason: z.string(),
  });

  app.post("/api/admin/manual-block", requireTenant, asyncHandler(async (req, res) => {
    const parsed = createManualBlockSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }
    const { propertyId, startTimeUtc, endTimeUtc, reason } = parsed.data;
    const tenantId = getTenantId(req);
    await availabilityEngine.createManualBlock(tenantId, propertyId, startTimeUtc, endTimeUtc, reason);
    sendSuccess(res, { success: true });
  }));

  // Creates a manual availability slot at the property level.
  // agentId is optional — if provided, the slot is reserved for that agent;
  // if omitted, any agent can be assigned to a booking in this slot.
  // unitId is always set to null (property-centric design).
  const createSlotSchema = z.object({
    propertyId: z.string(),
    agentId: z.string().optional(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
  });

  app.post("/api/availability/slots", requireTenant, asyncHandler(async (req, res) => {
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

  app.post("/api/simulate/lead", asyncHandler(async (req, res) => {
    await simulateInboundLead();
    sendSuccess(res, { message: "Inbound lead simulated" });
  }));

  app.post("/api/simulate/pms-update", asyncHandler(async (req, res) => {
    await simulateRandomPMSUpdate();
    sendSuccess(res, { message: "PMS update simulated" });
  }));

  app.get("/api/write-back-queue/status", asyncHandler(async (req, res) => {
    const status = writeBackQueue.getQueueStatus();
    sendSuccess(res, status);
  }));

  app.get("/api/leads", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const source = req.query.source as string | undefined;
    const state = req.query.state as string | undefined;
    const disposition = req.query.disposition as string | undefined;
    const leads = await storage.getLeadConversations(tenantId, { source, state, disposition });
    sendSuccess(res, leads);
  }));

  app.get("/api/leads/stats", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const stats = await storage.getLeadStats(tenantId);
    sendSuccess(res, stats);
  }));

  app.get("/api/leads/:id", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const lead = await storage.getLeadConversationById(tenantId, req.params.id);
    if (!lead) {
      return sendNotFound(res, "Lead");
    }
    sendSuccess(res, lead);
  }));

  app.get("/api/leads/:id/messages", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const messages = await storage.getMessagesForConversation(tenantId, req.params.id);
    sendSuccess(res, messages);
  }));

  const updateDispositionSchema = z.object({
    disposition: z.enum(["NO_AVAILABILITY", "DECLINED", "NO_RESPONSE", "BOOKED"]),
  });

  app.patch("/api/leads/:id/disposition", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const lead = await storage.getLeadConversationById(tenantId, id);
    if (!lead) {
      return sendNotFound(res, "Lead");
    }
    
    const parsed = updateDispositionSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }
    
    await storage.updateLeadDisposition(id, parsed.data.disposition);
    sendSuccess(res, { message: "Disposition updated", disposition: parsed.data.disposition });
  }));

  // Appointments endpoint returns bookings and soft locks with prospect/agent details.
  // Supports filtering by propertyId, agentId, time range, and status.
  // unitId filter is retained for backward compatibility but most bookings
  // will have unitId = null since tours are property-level.
  app.get("/api/appointments", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const { propertyId, unitId, agentId, startTime, endTime, status } = req.query;
    const filters: { 
      propertyId?: string; 
      unitId?: string; 
      agentId?: string; 
      startTime?: Date; 
      endTime?: Date;
      status?: string[];
    } = {};
    
    if (propertyId && typeof propertyId === "string") filters.propertyId = propertyId;
    if (unitId && typeof unitId === "string") filters.unitId = unitId;
    if (agentId && typeof agentId === "string") filters.agentId = agentId;
    if (startTime && typeof startTime === "string") filters.startTime = new Date(startTime);
    if (endTime && typeof endTime === "string") filters.endTime = new Date(endTime);
    if (status && typeof status === "string") filters.status = status.split(",");
    
    const appointments = await storage.getAppointments(tenantId, filters);
    sendSuccess(res, appointments);
  }));

  app.get("/api/health", asyncHandler(async (req, res) => {
    const health = await getHealthStatus();
    const statusCode = health.status === "healthy" ? 200 : health.status === "degraded" ? 200 : 503;
    res.status(statusCode).json(health);
  }));

  app.get("/api/metrics", asyncHandler(async (req, res) => {
    const metrics = await getAllMetrics();
    sendSuccess(res, metrics);
  }));

  app.get("/api/admin/logs", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const { actorId, action, since } = req.query;
    const filters: { actorId?: string; action?: string; since?: Date } = {};
    
    if (actorId && typeof actorId === "string") filters.actorId = actorId;
    if (action && typeof action === "string") filters.action = action;
    if (since && typeof since === "string") filters.since = new Date(since);
    
    const logs = await storage.getActionLogs(tenantId, filters);
    sendSuccess(res, logs);
  }));

  app.get("/api/admin/queue", asyncHandler(async (req, res) => {
    const queueStatus = writeBackQueue.getQueueStatus();
    sendSuccess(res, queueStatus);
  }));

  app.get("/api/admin/ai-tools", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const { getAllTasks } = await import("./services/aiTaskRegistry");
    const allTasks = getAllTasks();
    const permissions = await storage.getAIToolPermissions(tenantId);
    const permMap = new Map(permissions.map(p => [p.taskName, p.enabled === "true"]));

    const tools = allTasks.map(task => ({
      taskName: task.taskName,
      displayName: task.displayName,
      description: task.description,
      category: task.category,
      enabled: permMap.has(task.taskName) ? permMap.get(task.taskName)! : task.defaultEnabled,
    }));

    sendSuccess(res, tools);
  }));

  app.get("/api/admin/settings", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const tenant = await storage.getTenant(tenantId);
    const settings = await storage.getTenantSettings(tenantId);
    sendSuccess(res, { tenantName: tenant?.name || "", ...settings });
  }));

  app.get("/api/admin/ai-defaults", requireTenant, asyncHandler(async (_req, res) => {
    const { DEFAULT_SYSTEM_PROMPT, DEFAULT_TOOL_DESCRIPTIONS } = await import("./services/conversationHandler");
    const { getAllTasks, TOOL_TO_TASK_MAP } = await import("./services/aiTaskRegistry");
    const tasks = getAllTasks();
    sendSuccess(res, {
      defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT,
      defaultToolDescriptions: DEFAULT_TOOL_DESCRIPTIONS,
      defaultDisabledMessages: Object.fromEntries(tasks.map(t => [t.taskName, t.disabledMessage])),
      toolToTaskMap: TOOL_TO_TASK_MAP,
    });
  }));

  app.patch("/api/admin/settings", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);

    const settingsSchema = z.object({
      tenantName: z.string().min(1).optional(),
      fromEmail: z.string().optional(),
      replyToEmail: z.string().optional(),
      websiteUrl: z.string().optional(),
      timezone: z.string().optional(),
      softLockDurationMinutes: z.number().min(1).max(60).optional(),
      tourReminderHours: z.number().min(0).max(72).optional(),
      tourLeadTimeHours: z.number().min(0).max(48).optional(),
      leasingOfficePhone: z.string().optional(),
      leasingOfficeEmail: z.string().optional(),
      aiGreetingMessage: z.string().optional(),
      aiSystemPrompt: z.string().optional(),
      aiToolDescriptions: z.record(z.string(), z.string()).optional(),
      aiToolDisabledMessages: z.record(z.string(), z.string()).optional(),
    });

    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }

    const { tenantName, ...settingsUpdate } = parsed.data;

    if (tenantName) {
      await storage.updateTenantName(tenantId, tenantName);
    }

    const updated = await storage.updateTenantSettings(tenantId, settingsUpdate);
    const tenant = await storage.getTenant(tenantId);
    sendSuccess(res, { tenantName: tenant?.name || "", ...updated });
  }));

  app.patch("/api/admin/ai-tools/:taskName", requireTenant, asyncHandler(async (req, res) => {
    const tenantId = getTenantId(req);
    const { taskName } = req.params;

    const { getTaskByName } = await import("./services/aiTaskRegistry");
    const task = getTaskByName(taskName as string);
    if (!task) {
      return sendNotFound(res, "AI Task");
    }

    const schema = z.object({ enabled: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }

    const result = await storage.upsertAIToolPermission(tenantId, taskName as string, parsed.data.enabled);
    sendSuccess(res, {
      taskName: task.taskName,
      displayName: task.displayName,
      enabled: result.enabled === "true",
    });
  }));

  return httpServer;
}
