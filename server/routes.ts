import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { seedMockData, simulateInboundLead, simulateRandomPMSUpdate } from "./services/mockDataService";
import { availabilityEngine } from "./services/availabilityEngine";
import { writeBackQueue } from "./services/pmsAdapter";
import { z } from "zod";

let dataSeeded = false;

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  app.post("/api/seed", async (req, res) => {
    if (dataSeeded) {
      return res.json({ message: "Data already seeded" });
    }
    
    try {
      await seedMockData();
      dataSeeded = true;
      res.json({ success: true, message: "Mock data seeded successfully" });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/properties", async (req, res) => {
    try {
      const properties = await storage.getPropertyWithVacancyCounts();
      res.json(properties);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/properties/:id", async (req, res) => {
    try {
      const property = await storage.getProperty(req.params.id);
      if (!property) {
        return res.status(404).json({ error: "Property not found" });
      }
      res.json(property);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/units", async (req, res) => {
    try {
      const propertyId = req.query.propertyId as string | undefined;
      const units = await storage.getUnits(propertyId);
      res.json(units);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/units/:id", async (req, res) => {
    try {
      const unit = await storage.getUnit(req.params.id);
      if (!unit) {
        return res.status(404).json({ error: "Unit not found" });
      }
      res.json(unit);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.patch("/api/units/:id/agent", async (req, res) => {
    try {
      const { agentId } = req.body;
      const unit = await storage.updateUnitAgent(req.params.id, agentId || null);
      if (!unit) {
        return res.status(404).json({ error: "Unit not found" });
      }
      res.json(unit);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/agents", async (req, res) => {
    try {
      const propertyId = req.query.propertyId as string | undefined;
      const agents = await storage.getAgents(propertyId);
      res.json(agents);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/agents/:id", async (req, res) => {
    try {
      const agent = await storage.getAgent(req.params.id);
      if (!agent) {
        return res.status(404).json({ error: "Agent not found" });
      }
      res.json(agent);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/active-negotiations", async (req, res) => {
    try {
      const unitId = req.query.unitId as string | undefined;
      const negotiations = await storage.getActiveNegotiations(unitId);
      res.json(negotiations);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/calendar/:unitId", async (req, res) => {
    try {
      const { unitId } = req.params;
      const startTime = req.query.startTime ? new Date(req.query.startTime as string) : new Date();
      const endTime = req.query.endTime ? new Date(req.query.endTime as string) : new Date(startTime.getTime() + 30 * 24 * 60 * 60 * 1000);

      const availability = await storage.getAvailabilityForUnit(unitId, startTime, endTime);
      const negotiations = await storage.getActiveNegotiations(unitId);

      res.json({
        availability,
        negotiations,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  const checkAvailabilitySchema = z.object({
    unitId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
  });

  app.post("/api/availability/check", async (req, res) => {
    try {
      const { unitId, startTimeUtc, endTimeUtc } = checkAvailabilitySchema.parse(req.body);
      const result = await availabilityEngine.checkAvailability(unitId, startTimeUtc, endTimeUtc);
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  const requestSoftLockSchema = z.object({
    prospectId: z.string(),
    unitId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
  });

  app.post("/api/availability/soft-lock", async (req, res) => {
    try {
      const { prospectId, unitId, startTimeUtc, endTimeUtc } = requestSoftLockSchema.parse(req.body);
      const result = await availabilityEngine.requestSoftLock(prospectId, unitId, startTimeUtc, endTimeUtc);
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.delete("/api/availability/soft-lock/:lockId", async (req, res) => {
    try {
      const { lockId } = req.params;
      const success = await availabilityEngine.breakSoftLock(lockId);
      res.json({ success });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  const createManualBlockSchema = z.object({
    unitId: z.string(),
    startTimeUtc: z.string().transform(s => new Date(s)),
    endTimeUtc: z.string().transform(s => new Date(s)),
    reason: z.string(),
  });

  app.post("/api/admin/manual-block", async (req, res) => {
    try {
      const { unitId, startTimeUtc, endTimeUtc, reason } = createManualBlockSchema.parse(req.body);
      await availabilityEngine.createManualBlock(unitId, startTimeUtc, endTimeUtc, reason);
      res.json({ success: true });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.post("/api/simulate/lead", async (req, res) => {
    try {
      await simulateInboundLead();
      res.json({ success: true, message: "Inbound lead simulated" });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/simulate/pms-update", async (req, res) => {
    try {
      await simulateRandomPMSUpdate();
      res.json({ success: true, message: "PMS update simulated" });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/write-back-queue/status", async (req, res) => {
    try {
      const status = writeBackQueue.getQueueStatus();
      res.json(status);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/leads", async (req, res) => {
    try {
      const source = req.query.source as string | undefined;
      const state = req.query.state as string | undefined;
      const leads = await storage.getLeadConversations({ source, state });
      res.json(leads);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/leads/stats", async (req, res) => {
    try {
      const stats = await storage.getLeadStats();
      res.json(stats);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/leads/:id", async (req, res) => {
    try {
      const lead = await storage.getLeadConversationById(req.params.id);
      if (!lead) {
        return res.status(404).json({ error: "Lead not found" });
      }
      res.json(lead);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/leads/:id/messages", async (req, res) => {
    try {
      const messages = await storage.getMessagesForConversation(req.params.id);
      res.json(messages);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  return httpServer;
}
