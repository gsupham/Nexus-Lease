import { Router, Request, Response } from "express";
import { storage } from "../storage";
import { sendSuccess, sendNotFound, asyncHandler } from "../lib/apiHelpers";
import { z } from "zod";
import { DEFAULT_TENANT_ID } from "../services/mockDataService";

const router = Router();

router.get("/properties", asyncHandler(async (req: Request, res: Response) => {
  const tenantId = (req.query.tenantId as string) || DEFAULT_TENANT_ID;
  const properties = await storage.getPublishedProperties(tenantId);
  
  const publicProperties = properties.map(p => ({
    id: p.id,
    name: p.name,
    address: p.address,
    headline: p.headline,
    publicDescription: p.publicDescription,
    photos: p.photos || [],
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

export default router;
