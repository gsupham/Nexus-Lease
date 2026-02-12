import { Router } from "express";
import { storage } from "../storage";
import { requireTenant, getTenantId } from "../middleware/tenantMiddleware";
import { sendSuccess, sendNotFound, sendValidationError, asyncHandler, validateBody } from "../lib/apiHelpers";
import { z } from "zod";

const router = Router();

const createAgentSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  email: z.string().email("Valid email is required"),
  phone: z.string().nullable().optional(),
  role: z.enum(["ADMIN", "MANAGER", "AGENT"]).optional().default("AGENT"),
});

const updateAgentSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  email: z.string().email().optional(),
  phone: z.string().nullable().optional(),
  role: z.enum(["ADMIN", "MANAGER", "AGENT"]).optional(),
});

const updateScheduleSchema = z.object({
  workSchedule: z.record(z.object({
    start: z.string(),
    end: z.string(),
    enabled: z.boolean(),
  })),
});

const assignPropertySchema = z.object({
  propertyId: z.string().min(1, "Property ID is required"),
});

router.get("/agents", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const propertyId = req.query.propertyId as string | undefined;
  const agents = await storage.getAgents(tenantId, propertyId);
  sendSuccess(res, agents);
}));

router.get("/agents/:id", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const agent = await storage.getAgent(tenantId, req.params.id);
  if (!agent) {
    return sendNotFound(res, "Agent");
  }
  sendSuccess(res, agent);
}));

router.post("/agents", requireTenant, asyncHandler(async (req, res) => {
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

router.patch("/agents/:id", requireTenant, asyncHandler(async (req, res) => {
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

router.delete("/agents/:id", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const deleted = await storage.deleteAgent(tenantId, req.params.id);
  if (!deleted) {
    return sendNotFound(res, "Agent");
  }
  sendSuccess(res, { success: true });
}));

router.patch("/agents/:id/schedule", requireTenant, asyncHandler(async (req, res) => {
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

router.get("/agents/:id/properties", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const assignments = await storage.getAgentPropertyAssignments(tenantId, req.params.id);
  sendSuccess(res, assignments);
}));

router.post("/agents/:id/properties", requireTenant, asyncHandler(async (req, res) => {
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

router.delete("/agents/:id/properties/:propertyId", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const removed = await storage.unassignAgentFromProperty(tenantId, req.params.id, req.params.propertyId);
  if (!removed) {
    return sendNotFound(res, "Assignment");
  }
  sendSuccess(res, { success: true });
}));

export default router;
