import { Router } from "express";
import { storage } from "../storage";
import { requireTenant, getTenantId } from "../middleware/tenantMiddleware";
import { sendSuccess, sendNotFound, sendValidationError, asyncHandler, formatZodErrors } from "../lib/apiHelpers";
import { z } from "zod";

const router = Router();

const updateDispositionSchema = z.object({
  disposition: z.enum(["NO_AVAILABILITY", "DECLINED", "NO_RESPONSE", "BOOKED"]),
});

router.get("/leads", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const source = req.query.source as string | undefined;
  const state = req.query.state as string | undefined;
  const disposition = req.query.disposition as string | undefined;
  const leads = await storage.getLeadConversations(tenantId, { source, state, disposition });
  sendSuccess(res, leads);
}));

router.get("/leads/stats", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const stats = await storage.getLeadStats(tenantId);
  sendSuccess(res, stats);
}));

router.get("/leads/:id", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const lead = await storage.getLeadConversationById(tenantId, req.params.id);
  if (!lead) {
    return sendNotFound(res, "Lead");
  }
  sendSuccess(res, lead);
}));

router.get("/leads/:id/messages", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const messages = await storage.getMessagesForConversation(tenantId, req.params.id);
  sendSuccess(res, messages);
}));

router.patch("/leads/:id/disposition", requireTenant, asyncHandler(async (req, res) => {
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

export default router;
