import { Router } from "express";
import { storage } from "../storage";
import { requireTenant, getTenantId } from "../middleware/tenantMiddleware";
import { writeBackQueue } from "../services/pmsAdapter";
import { getHealthStatus } from "../services/healthService";
import { getAllMetrics } from "../services/metricsService";
import { sendSuccess, sendNotFound, sendValidationError, asyncHandler, formatZodErrors } from "../lib/apiHelpers";
import { z } from "zod";

const router = Router();

router.get("/appointments", requireTenant, asyncHandler(async (req, res) => {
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

router.get("/health", asyncHandler(async (req, res) => {
  const health = await getHealthStatus();
  const statusCode = health.status === "healthy" ? 200 : health.status === "degraded" ? 200 : 503;
  res.status(statusCode).json(health);
}));

router.get("/metrics", asyncHandler(async (req, res) => {
  const metrics = await getAllMetrics();
  sendSuccess(res, metrics);
}));

router.get("/admin/logs", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const { actorId, action, since } = req.query;
  const filters: { actorId?: string; action?: string; since?: Date } = {};
  
  if (actorId && typeof actorId === "string") filters.actorId = actorId;
  if (action && typeof action === "string") filters.action = action;
  if (since && typeof since === "string") filters.since = new Date(since);
  
  const logs = await storage.getActionLogs(tenantId, filters);
  sendSuccess(res, logs);
}));

router.get("/admin/queue", asyncHandler(async (req, res) => {
  const queueStatus = writeBackQueue.getQueueStatus();
  sendSuccess(res, queueStatus);
}));

router.get("/admin/ai-tools", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const { getAllTasks } = await import("../services/aiTaskRegistry");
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

router.patch("/admin/ai-tools/:taskName", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const { taskName } = req.params;

  const { getTaskByName } = await import("../services/aiTaskRegistry");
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

router.get("/admin/settings", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const tenant = await storage.getTenant(tenantId);
  const settings = await storage.getTenantSettings(tenantId);
  sendSuccess(res, { tenantName: tenant?.name || "", ...settings });
}));

router.patch("/admin/settings", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);

  const settingsSchema = z.object({
    tenantName: z.string().min(1).optional(),
    fromEmail: z.string().optional(),
    replyToEmail: z.string().optional(),
    websiteUrl: z.string().optional(),
    timezone: z.string().optional(),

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

router.get("/admin/ai-defaults", requireTenant, asyncHandler(async (_req, res) => {
  const { DEFAULT_SYSTEM_PROMPT, DEFAULT_TOOL_DESCRIPTIONS } = await import("../services/conversationHandler");
  const { getAllTasks, TOOL_TO_TASK_MAP } = await import("../services/aiTaskRegistry");
  const tasks = getAllTasks();
  sendSuccess(res, {
    defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT,
    defaultToolDescriptions: DEFAULT_TOOL_DESCRIPTIONS,
    defaultDisabledMessages: Object.fromEntries(tasks.map(t => [t.taskName, t.disabledMessage])),
    toolToTaskMap: TOOL_TO_TASK_MAP,
  });
}));

export default router;
