import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { seedMockData, simulateInboundLead, simulateRandomPMSUpdate } from "./services/mockDataService";
import { availabilityEngine } from "./services/availabilityEngine";
import { writeBackQueue } from "./services/pmsAdapter";
import { bookingService } from "./services/bookingService";
import { registerSmsRoutes } from "./routes/smsRoutes";
import authRoutes from "./routes/authRoutes";
import { setupAuth } from "./services/authService";
import { getHealthStatus } from "./services/healthService";
import { getAllMetrics } from "./services/metricsService";
import { z } from "zod";
import { sendSuccess, sendNotFound, sendServerError, sendValidationError, sendError, validateBody, asyncHandler, formatZodErrors } from "./lib/apiHelpers";

let dataSeeded = false;

const DEFAULT_TENANT_ID = "default-tenant-001";

const updateUnitAgentSchema = z.object({
  agentId: z.string().nullable().optional(),
});

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  setupAuth(app);
  app.use("/api/auth", authRoutes);
  
  registerSmsRoutes(app);
  
  app.post("/api/seed", asyncHandler(async (req, res) => {
    if (dataSeeded) {
      return sendSuccess(res, { message: "Data already seeded" });
    }
    await seedMockData();
    dataSeeded = true;
    sendSuccess(res, { message: "Mock data seeded successfully" });
  }));

  app.get("/api/properties", asyncHandler(async (req, res) => {
    const properties = await storage.getPropertyWithVacancyCounts();
    sendSuccess(res, properties);
  }));

  app.get("/api/properties/:id", asyncHandler(async (req, res) => {
    const property = await storage.getProperty(req.params.id);
    if (!property) {
      return sendNotFound(res, "Property");
    }
    sendSuccess(res, property);
  }));

  app.get("/api/units", asyncHandler(async (req, res) => {
    const propertyId = req.query.propertyId as string | undefined;
    const units = await storage.getUnits(propertyId);
    sendSuccess(res, units);
  }));

  app.get("/api/units/:id", asyncHandler(async (req, res) => {
    const unit = await storage.getUnit(req.params.id);
    if (!unit) {
      return sendNotFound(res, "Unit");
    }
    sendSuccess(res, unit);
  }));

  app.patch("/api/units/:id/agent", asyncHandler(async (req, res) => {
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

  app.get("/api/agents", asyncHandler(async (req, res) => {
    const propertyId = req.query.propertyId as string | undefined;
    const agents = await storage.getAgents(propertyId);
    sendSuccess(res, agents);
  }));

  app.get("/api/agents/:id", asyncHandler(async (req, res) => {
    const agent = await storage.getAgent(req.params.id);
    if (!agent) {
      return sendNotFound(res, "Agent");
    }
    sendSuccess(res, agent);
  }));

  app.get("/api/soft-locks", asyncHandler(async (req, res) => {
    const slotId = req.query.slotId as string | undefined;
    const locks = await storage.getSoftLocks(slotId);
    sendSuccess(res, locks);
  }));

  app.get("/api/calendar/:unitId", asyncHandler(async (req, res) => {
    const { unitId } = req.params;
    const startTime = req.query.startTime ? new Date(req.query.startTime as string) : new Date();
    const endTime = req.query.endTime ? new Date(req.query.endTime as string) : new Date(startTime.getTime() + 30 * 24 * 60 * 60 * 1000);
    
    await availabilityEngine.expireSoftLocks();
    
    const availability = await storage.getAvailabilityForUnit(unitId, startTime, endTime);
    const allSoftLocks = await storage.getSoftLocks();
    const now = new Date();
    const softLocks = allSoftLocks.filter(lock => new Date(lock.expiresAt) > now);
    
    const negotiations = softLocks.map(lock => ({
      id: lock.id,
      prospectId: lock.prospectId,
      unitId: unitId,
      startTimeUtc: availability.find(a => a.id === lock.slotId)?.startTimeUtc.toISOString() || "",
      expiresAtUtc: lock.expiresAt.toISOString(),
      status: "SOFT_LOCK",
    }));
    
    sendSuccess(res, { availability, softLocks, negotiations });
  }));

  const checkAvailabilitySchema = z.object({
    unitId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
  });

  app.post("/api/availability/check", asyncHandler(async (req, res) => {
    const parsed = checkAvailabilitySchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }
    const { unitId, startTimeUtc, endTimeUtc } = parsed.data;
    const result = await availabilityEngine.checkAvailability(unitId, startTimeUtc, endTimeUtc);
    sendSuccess(res, result);
  }));

  const requestSoftLockSchema = z.object({
    prospectId: z.string(),
    unitId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
  });

  app.post("/api/availability/soft-lock", asyncHandler(async (req, res) => {
    const parsed = requestSoftLockSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }
    const { prospectId, unitId, startTimeUtc, endTimeUtc } = parsed.data;
    const tenantId = req.user?.tenantId || DEFAULT_TENANT_ID;
    const result = await availabilityEngine.requestSoftLock(tenantId, prospectId, unitId, startTimeUtc, endTimeUtc);
    sendSuccess(res, result);
  }));

  const manualBookingSchema = z.object({
    unitId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
    prospectName: z.string().min(1, "Prospect name is required"),
    prospectPhone: z.string().min(1, "Prospect phone is required"),
    prospectEmail: z.string().optional(),
    assignedAgentId: z.string().optional(),
  });

  app.post("/api/availability/manual-book", asyncHandler(async (req, res) => {
    const parsed = manualBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }
    const { unitId, startTimeUtc, endTimeUtc, prospectName, prospectPhone, prospectEmail, assignedAgentId } = parsed.data;
    
    const prospectId = `manual-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const tenantId = req.user?.tenantId || DEFAULT_TENANT_ID;
    
    const softLockResult = await availabilityEngine.requestSoftLock(tenantId, prospectId, unitId, startTimeUtc, endTimeUtc);
    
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
      activeUnitId: unitId,
      assignedAgentId: assignedAgentId || null,
      lastSlotOfferedId: softLockResult.lockId ? undefined : undefined,
    });
    
    sendSuccess(res, { 
      success: true, 
      prospectId, 
      softLockId: softLockResult.lockId,
      expiresAt: softLockResult.expiresAt
    }, 201);
  }));

  app.delete("/api/availability/soft-lock/:lockId", asyncHandler(async (req, res) => {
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

  app.post("/api/availability/confirm", asyncHandler(async (req, res) => {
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
    unitId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
    reason: z.string(),
  });

  app.post("/api/admin/manual-block", asyncHandler(async (req, res) => {
    const parsed = createManualBlockSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }
    const { unitId, startTimeUtc, endTimeUtc, reason } = parsed.data;
    const tenantId = req.user?.tenantId || DEFAULT_TENANT_ID;
    await availabilityEngine.createManualBlock(tenantId, unitId, startTimeUtc, endTimeUtc, reason);
    sendSuccess(res, { success: true });
  }));

  const createSlotSchema = z.object({
    unitId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
  });

  app.post("/api/availability/slots", asyncHandler(async (req, res) => {
    const parsed = createSlotSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendValidationError(res, formatZodErrors(parsed.error.errors));
    }
    const { unitId, startTimeUtc, endTimeUtc } = parsed.data;
    const tenantId = req.user?.tenantId || DEFAULT_TENANT_ID;
    const entry = await storage.createAvailabilityEntry({
      tenantId,
      unitId,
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

  app.get("/api/leads", asyncHandler(async (req, res) => {
    const source = req.query.source as string | undefined;
    const state = req.query.state as string | undefined;
    const disposition = req.query.disposition as string | undefined;
    const leads = await storage.getLeadConversations({ source, state, disposition });
    sendSuccess(res, leads);
  }));

  app.get("/api/leads/stats", asyncHandler(async (req, res) => {
    const stats = await storage.getLeadStats();
    sendSuccess(res, stats);
  }));

  app.get("/api/leads/:id", asyncHandler(async (req, res) => {
    const lead = await storage.getLeadConversationById(req.params.id);
    if (!lead) {
      return sendNotFound(res, "Lead");
    }
    sendSuccess(res, lead);
  }));

  app.get("/api/leads/:id/messages", asyncHandler(async (req, res) => {
    const messages = await storage.getMessagesForConversation(req.params.id);
    sendSuccess(res, messages);
  }));

  const updateDispositionSchema = z.object({
    disposition: z.enum(["NO_AVAILABILITY", "DECLINED", "NO_RESPONSE", "BOOKED"]),
  });

  app.patch("/api/leads/:id/disposition", asyncHandler(async (req, res) => {
    const { id } = req.params;
    const lead = await storage.getLeadConversationById(id);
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

  app.get("/api/appointments", asyncHandler(async (req, res) => {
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
    
    const appointments = await storage.getAppointments(filters);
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

  app.get("/api/admin/logs", asyncHandler(async (req, res) => {
    const { actorId, action, since } = req.query;
    const filters: { actorId?: string; action?: string; since?: Date } = {};
    
    if (actorId && typeof actorId === "string") filters.actorId = actorId;
    if (action && typeof action === "string") filters.action = action;
    if (since && typeof since === "string") filters.since = new Date(since);
    
    const logs = await storage.getActionLogs(filters);
    sendSuccess(res, logs);
  }));

  app.get("/api/admin/queue", asyncHandler(async (req, res) => {
    const queueStatus = writeBackQueue.getQueueStatus();
    sendSuccess(res, queueStatus);
  }));

  return httpServer;
}
