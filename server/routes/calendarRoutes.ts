import { Router } from "express";
import { storage } from "../storage";
import { requireTenant, getTenantId } from "../middleware/tenantMiddleware";
import { sendSuccess, asyncHandler } from "../lib/apiHelpers";

const router = Router();

router.get("/calendar/tenant", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const startTime = req.query.startTime ? new Date(req.query.startTime as string) : new Date();
  const endTime = req.query.endTime ? new Date(req.query.endTime as string) : new Date(startTime.getTime() + 30 * 24 * 60 * 60 * 1000);

  const availability = await storage.getAvailabilityForTenant(tenantId, startTime, endTime);

  sendSuccess(res, { availability });
}));

router.get("/calendar/property/:propertyId", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const { propertyId } = req.params;
  const startTime = req.query.startTime ? new Date(req.query.startTime as string) : new Date();
  const endTime = req.query.endTime ? new Date(req.query.endTime as string) : new Date(startTime.getTime() + 30 * 24 * 60 * 60 * 1000);

  const availability = await storage.getBookedSlotsForProperty(tenantId, propertyId, startTime, endTime);

  sendSuccess(res, { availability });
}));

export default router;
