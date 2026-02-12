import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { seedMockData, simulateInboundLead, simulateRandomPMSUpdate } from "./services/mockDataService";
import { writeBackQueue } from "./services/pmsAdapter";

import { registerSmsRoutes } from "./routes/smsRoutes";
import authRoutes from "./routes/authRoutes";
import publicRoutes from "./routes/publicRoutes";
import propertyRoutes from "./routes/propertyRoutes";
import agentRoutes from "./routes/agentRoutes";
import calendarRoutes from "./routes/calendarRoutes";
import availabilityRoutes from "./routes/availabilityRoutes";
import leadRoutes from "./routes/leadRoutes";
import adminRoutes from "./routes/adminRoutes";
import { setupAuth } from "./services/authService";
import { registerObjectStorageRoutes } from "./replit_integrations/object_storage";
import { sendSuccess, asyncHandler } from "./lib/apiHelpers";

export { getTenantId } from "./middleware/tenantMiddleware";

let dataSeeded = false;

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  setupAuth(app);
  app.use("/api/auth", authRoutes);
  app.use("/api/public", publicRoutes);
  
  registerObjectStorageRoutes(app);
  registerSmsRoutes(app);
  
  app.use("/api", propertyRoutes);
  app.use("/api", agentRoutes);
  app.use("/api", calendarRoutes);
  app.use("/api", availabilityRoutes);
  app.use("/api", leadRoutes);
  app.use("/api", adminRoutes);
  
  app.post("/api/seed", asyncHandler(async (req, res) => {
    if (dataSeeded) {
      return sendSuccess(res, { message: "Data already seeded" });
    }
    await seedMockData();
    dataSeeded = true;
    sendSuccess(res, { message: "Mock data seeded successfully" });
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

  return httpServer;
}
