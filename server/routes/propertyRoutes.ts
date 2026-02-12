import { Router } from "express";
import { storage } from "../storage";
import { requireTenant, getTenantId } from "../middleware/tenantMiddleware";
import { sendSuccess, sendNotFound, sendError, sendValidationError, asyncHandler, validateBody } from "../lib/apiHelpers";
import { z } from "zod";

const router = Router();

const updateUnitAgentSchema = z.object({
  agentId: z.string().nullable().optional(),
});

const updatePhotosSchema = z.object({
  photos: z.array(z.string()),
});

const updateDetailsSchema = z.object({
  headline: z.string().nullable().optional(),
  publicDescription: z.string().nullable().optional(),
});

router.get("/tenant/template", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const tenant = await storage.getTenant(tenantId);
  if (!tenant) {
    return sendNotFound(res, "Tenant");
  }
  sendSuccess(res, { template: tenant.publicTemplate });
}));

router.patch("/tenant/template", requireTenant, asyncHandler(async (req, res) => {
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

router.get("/properties", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const properties = await storage.getPropertyWithVacancyCounts(tenantId);
  sendSuccess(res, properties);
}));

router.get("/properties/:id", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const property = await storage.getProperty(tenantId, req.params.id);
  if (!property) {
    return sendNotFound(res, "Property");
  }
  sendSuccess(res, property);
}));

router.patch("/properties/:id/photos", requireTenant, asyncHandler(async (req, res) => {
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

router.patch("/properties/:id/details", requireTenant, asyncHandler(async (req, res) => {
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

router.patch("/properties/:id/publish", requireTenant, asyncHandler(async (req, res) => {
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

router.get("/units", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const propertyId = req.query.propertyId as string | undefined;
  const units = await storage.getUnits(tenantId, propertyId);
  sendSuccess(res, units);
}));

router.get("/units/:id", requireTenant, asyncHandler(async (req, res) => {
  const tenantId = getTenantId(req);
  const unit = await storage.getUnit(tenantId, req.params.id);
  if (!unit) {
    return sendNotFound(res, "Unit");
  }
  sendSuccess(res, unit);
}));

router.patch("/units/:id/agent", requireTenant, asyncHandler(async (req, res) => {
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

router.patch("/units/:id/photos", requireTenant, asyncHandler(async (req, res) => {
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

router.patch("/units/:id/details", requireTenant, asyncHandler(async (req, res) => {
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

router.patch("/units/:id/publish", requireTenant, asyncHandler(async (req, res) => {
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

export default router;
