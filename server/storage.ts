import { 
  type Property, type InsertProperty,
  type Unit, type InsertUnit,
  type Agent, type InsertAgent,
  type AvailabilityCache, type InsertAvailabilityCache,
  type SoftLock, type InsertSoftLock,
  type LeadConversation, type InsertLeadConversation,
  type Message, type InsertMessage,
  type ActionLog, type InsertActionLog,
  properties, units, agents, availabilityCache, softLocks, leadConversations, messages, actionLogs
} from "@shared/schema";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { eq, and, gte, lte, sql, desc, inArray } from "drizzle-orm";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set");
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db = drizzle(pool);

export interface IStorage {
  createProperty(property: InsertProperty): Promise<Property>;
  getProperties(): Promise<Property[]>;
  getProperty(id: string): Promise<Property | undefined>;
  
  createUnit(unit: InsertUnit): Promise<Unit>;
  getUnits(propertyId?: string): Promise<Unit[]>;
  getUnit(id: string): Promise<Unit | undefined>;
  updateUnitStatus(id: string, status: "Vacant" | "Occupied" | "Notice"): Promise<void>;
  updateUnitAgent(id: string, agentId: string | null): Promise<Unit | undefined>;
  
  createAgent(agent: InsertAgent): Promise<Agent>;
  getAgent(id: string): Promise<Agent | undefined>;
  getAgents(propertyId?: string): Promise<Agent[]>;
  
  createAvailabilityEntry(entry: InsertAvailabilityCache): Promise<AvailabilityCache>;
  getAvailabilityEntryById(id: string): Promise<AvailabilityCache | undefined>;
  getAvailabilityForUnit(unitId: string, startTime: Date, endTime: Date): Promise<AvailabilityCache[]>;
  updateAvailabilityEntryStatus(id: string, status: "AVAILABLE" | "SOFT_LOCK" | "BOOKED" | "PMS_BLOCKED"): Promise<void>;
  expireSlotLocks(): Promise<void>;
  deleteAvailabilityEntry(id: string): Promise<boolean>;
  
  createSoftLock(lock: InsertSoftLock): Promise<SoftLock>;
  getSoftLocks(slotId?: string): Promise<SoftLock[]>;
  getSoftLockById(id: string): Promise<SoftLock | undefined>;
  getSoftLocksByProspectId(prospectId: string): Promise<SoftLock[]>;
  getExpiredSoftLocks(): Promise<SoftLock[]>;
  expireSoftLocks(): Promise<void>;
  deleteSoftLock(id: string): Promise<boolean>;
  
  createOrUpdateLeadConversation(conversation: InsertLeadConversation): Promise<LeadConversation>;
  getLeadConversation(prospectId: string): Promise<LeadConversation | undefined>;
  getLeadConversationById(id: string): Promise<LeadConversation | undefined>;
  getLeadConversations(filters?: { source?: string; state?: string; disposition?: string }): Promise<LeadConversation[]>;
  updateLeadConversationState(prospectId: string, state: string, pmsSyncStatus?: string): Promise<void>;
  updateLeadDisposition(id: string, disposition: string): Promise<void>;
  
  createMessage(message: InsertMessage): Promise<Message>;
  getMessagesForConversation(conversationId: string): Promise<Message[]>;
  
  createActionLog(log: InsertActionLog): Promise<ActionLog>;
  getActionLogs(filters?: { actorId?: string; action?: string; since?: Date }): Promise<ActionLog[]>;
  getActionLogCount(action: string, actorId: string, since: Date): Promise<number>;
  
  getPropertyWithVacancyCounts(): Promise<Array<Property & { vacantCount: number; totalCount: number }>>;
  getLeadStats(): Promise<{ bySource: Record<string, number>; byState: Record<string, number>; total: number }>;
  
  confirmBookingTransaction(slotId: string, softLockId: string, prospectId: string): Promise<void>;
  
  getAppointments(filters?: { 
    propertyId?: string; 
    unitId?: string; 
    agentId?: string; 
    startTime?: Date; 
    endTime?: Date;
    status?: string[];
  }): Promise<Array<{
    id: string;
    unitId: string;
    unitNumber: string;
    propertyId: string;
    propertyName: string;
    startTimeUtc: Date;
    endTimeUtc: Date;
    status: string;
    prospectId: string | null;
    prospectName: string | null;
    prospectPhone: string | null;
    prospectEmail: string | null;
    agentId: string | null;
    agentName: string | null;
    conversationState: string | null;
    softLockExpiresAt: Date | null;
  }>>;
}

export class DbStorage implements IStorage {
  async createProperty(property: InsertProperty): Promise<Property> {
    const [result] = await db.insert(properties).values(property).returning();
    return result;
  }

  async getProperties(): Promise<Property[]> {
    return await db.select().from(properties);
  }

  async getProperty(id: string): Promise<Property | undefined> {
    const [result] = await db.select().from(properties).where(eq(properties.id, id));
    return result;
  }

  async createUnit(unit: InsertUnit): Promise<Unit> {
    const [result] = await db.insert(units).values(unit).returning();
    return result;
  }

  async getUnits(propertyId?: string): Promise<Unit[]> {
    if (propertyId) {
      return await db.select().from(units).where(eq(units.propertyId, propertyId));
    }
    return await db.select().from(units);
  }

  async getUnit(id: string): Promise<Unit | undefined> {
    const [result] = await db.select().from(units).where(eq(units.id, id));
    return result;
  }

  async updateUnitStatus(id: string, status: "Vacant" | "Occupied" | "Notice"): Promise<void> {
    await db.update(units).set({ status }).where(eq(units.id, id));
  }

  async updateUnitAgent(id: string, agentId: string | null): Promise<Unit | undefined> {
    const [result] = await db.update(units).set({ assignedAgentId: agentId }).where(eq(units.id, id)).returning();
    return result;
  }

  async createAgent(agent: InsertAgent): Promise<Agent> {
    const [result] = await db.insert(agents).values(agent).returning();
    return result;
  }

  async getAgent(id: string): Promise<Agent | undefined> {
    const [result] = await db.select().from(agents).where(eq(agents.id, id));
    return result;
  }

  async getAgents(propertyId?: string): Promise<Agent[]> {
    if (propertyId) {
      return await db.select().from(agents).where(eq(agents.propertyIdLink, propertyId));
    }
    return await db.select().from(agents);
  }

  async createAvailabilityEntry(entry: InsertAvailabilityCache): Promise<AvailabilityCache> {
    const [result] = await db.insert(availabilityCache).values(entry).returning();
    return result;
  }

  async getAvailabilityEntryById(id: string): Promise<AvailabilityCache | undefined> {
    const [result] = await db.select().from(availabilityCache).where(eq(availabilityCache.id, id));
    return result;
  }

  async getAvailabilityForUnit(unitId: string, startTime: Date, endTime: Date): Promise<AvailabilityCache[]> {
    return await db
      .select()
      .from(availabilityCache)
      .where(
        and(
          eq(availabilityCache.unitId, unitId),
          lte(availabilityCache.startTimeUtc, endTime),
          gte(availabilityCache.endTimeUtc, startTime)
        )
      );
  }

  async updateAvailabilityEntryStatus(id: string, status: "AVAILABLE" | "SOFT_LOCK" | "BOOKED" | "PMS_BLOCKED"): Promise<void> {
    await db.update(availabilityCache).set({ status, lockExpiresAt: null }).where(eq(availabilityCache.id, id));
  }

  async expireSlotLocks(): Promise<void> {
    await db
      .update(availabilityCache)
      .set({ status: "AVAILABLE", lockExpiresAt: null })
      .where(
        and(
          eq(availabilityCache.status, "SOFT_LOCK"),
          lte(availabilityCache.lockExpiresAt, sql`NOW()`)
        )
      );
  }

  async deleteAvailabilityEntry(id: string): Promise<boolean> {
    const result = await db.delete(availabilityCache).where(eq(availabilityCache.id, id)).returning();
    return result.length > 0;
  }

  async createSoftLock(lock: InsertSoftLock): Promise<SoftLock> {
    const [result] = await db.insert(softLocks).values(lock).returning();
    return result;
  }

  async getSoftLocks(slotId?: string): Promise<SoftLock[]> {
    if (slotId) {
      return await db.select().from(softLocks).where(eq(softLocks.slotId, slotId));
    }
    return await db.select().from(softLocks);
  }

  async getSoftLockById(id: string): Promise<SoftLock | undefined> {
    const [result] = await db.select().from(softLocks).where(eq(softLocks.id, id));
    return result;
  }

  async expireSoftLocks(): Promise<void> {
    await db
      .delete(softLocks)
      .where(lte(softLocks.expiresAt, sql`NOW()`));
  }

  async getExpiredSoftLocks(): Promise<SoftLock[]> {
    return await db.select().from(softLocks).where(lte(softLocks.expiresAt, sql`NOW()`));
  }

  async getSoftLocksByProspectId(prospectId: string): Promise<SoftLock[]> {
    return await db.select().from(softLocks).where(eq(softLocks.prospectId, prospectId));
  }

  async deleteSoftLock(id: string): Promise<boolean> {
    const result = await db.delete(softLocks).where(eq(softLocks.id, id)).returning();
    return result.length > 0;
  }

  async createOrUpdateLeadConversation(conversation: InsertLeadConversation): Promise<LeadConversation> {
    const existing = await this.getLeadConversation(conversation.prospectId);
    if (existing) {
      const [result] = await db
        .update(leadConversations)
        .set({ ...conversation, updatedAt: new Date() })
        .where(eq(leadConversations.prospectId, conversation.prospectId))
        .returning();
      return result;
    }
    const [result] = await db.insert(leadConversations).values(conversation).returning();
    return result;
  }

  async getLeadConversation(prospectId: string): Promise<LeadConversation | undefined> {
    const [result] = await db.select().from(leadConversations).where(eq(leadConversations.prospectId, prospectId));
    return result;
  }

  async getLeadConversationById(id: string): Promise<LeadConversation | undefined> {
    const [result] = await db.select().from(leadConversations).where(eq(leadConversations.id, id));
    return result;
  }

  async getLeadConversations(filters?: { source?: string; state?: string; disposition?: string }): Promise<LeadConversation[]> {
    let query = db.select().from(leadConversations);
    const conditions = [];
    
    if (filters?.source) {
      conditions.push(eq(leadConversations.source, filters.source as any));
    }
    if (filters?.state) {
      conditions.push(eq(leadConversations.currentState, filters.state as any));
    }
    if (filters?.disposition) {
      conditions.push(eq(leadConversations.disposition, filters.disposition as any));
    }
    
    if (conditions.length > 0) {
      return await db.select().from(leadConversations).where(and(...conditions)).orderBy(desc(leadConversations.updatedAt));
    }
    
    return await db.select().from(leadConversations).orderBy(desc(leadConversations.updatedAt));
  }

  async updateLeadConversationState(prospectId: string, state: string, pmsSyncStatus?: string): Promise<void> {
    const updateData: any = { currentState: state, updatedAt: new Date() };
    if (pmsSyncStatus !== undefined) {
      updateData.pmsSyncStatus = pmsSyncStatus;
    }
    await db.update(leadConversations).set(updateData).where(eq(leadConversations.prospectId, prospectId));
  }

  async updateLeadDisposition(id: string, disposition: string): Promise<void> {
    await db.update(leadConversations)
      .set({ disposition: disposition as any, updatedAt: new Date() })
      .where(eq(leadConversations.id, id));
  }

  async createMessage(message: InsertMessage): Promise<Message> {
    const [result] = await db.insert(messages).values(message).returning();
    return result;
  }

  async getMessagesForConversation(conversationId: string): Promise<Message[]> {
    return await db.select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(messages.createdAt);
  }

  async getLeadStats(): Promise<{ bySource: Record<string, number>; byState: Record<string, number>; total: number }> {
    const leads = await db.select().from(leadConversations);
    const bySource: Record<string, number> = {};
    const byState: Record<string, number> = {};
    
    leads.forEach(lead => {
      bySource[lead.source] = (bySource[lead.source] || 0) + 1;
      byState[lead.currentState] = (byState[lead.currentState] || 0) + 1;
    });
    
    return { bySource, byState, total: leads.length };
  }

  async getPropertyWithVacancyCounts(): Promise<Array<Property & { vacantCount: number; totalCount: number }>> {
    const result = await db
      .select({
        id: properties.id,
        name: properties.name,
        address: properties.address,
        timezone: properties.timezone,
        metadata: properties.metadata,
        createdAt: properties.createdAt,
        tenantId: properties.tenantId,
        vacantCount: sql<number>`COUNT(CASE WHEN ${units.status} = 'Vacant' THEN 1 END)`,
        totalCount: sql<number>`COUNT(${units.id})`,
      })
      .from(properties)
      .leftJoin(units, eq(properties.id, units.propertyId))
      .groupBy(properties.id, properties.metadata, properties.tenantId);

    return result.map(row => ({
      ...row,
      vacantCount: Number(row.vacantCount),
      totalCount: Number(row.totalCount),
    }));
  }

  async createActionLog(log: InsertActionLog): Promise<ActionLog> {
    const [result] = await db.insert(actionLogs).values(log).returning();
    return result;
  }

  async getActionLogs(filters?: { actorId?: string; action?: string; since?: Date }): Promise<ActionLog[]> {
    const conditions = [];
    
    if (filters?.actorId) {
      conditions.push(eq(actionLogs.actorId, filters.actorId));
    }
    if (filters?.action) {
      conditions.push(eq(actionLogs.action, filters.action));
    }
    if (filters?.since) {
      conditions.push(gte(actionLogs.createdAt, filters.since));
    }
    
    if (conditions.length > 0) {
      return await db.select().from(actionLogs).where(and(...conditions)).orderBy(desc(actionLogs.createdAt));
    }
    
    return await db.select().from(actionLogs).orderBy(desc(actionLogs.createdAt)).limit(100);
  }

  async getActionLogCount(action: string, actorId: string, since: Date): Promise<number> {
    const result = await db
      .select({ count: sql<number>`count(*)` })
      .from(actionLogs)
      .where(
        and(
          eq(actionLogs.action, action),
          eq(actionLogs.actorId, actorId),
          gte(actionLogs.createdAt, since)
        )
      );
    return Number(result[0]?.count || 0);
  }

  async confirmBookingTransaction(slotId: string, softLockId: string, prospectId: string): Promise<void> {
    await db.transaction(async (tx) => {
      await tx.update(availabilityCache)
        .set({ status: "BOOKED" })
        .where(eq(availabilityCache.id, slotId));
      
      await tx.delete(softLocks)
        .where(eq(softLocks.id, softLockId));
      
      await tx.update(leadConversations)
        .set({ currentState: "CONFIRMING", pmsSyncStatus: "PENDING" })
        .where(eq(leadConversations.prospectId, prospectId));
    });
  }

  async getAppointments(filters?: { 
    propertyId?: string; 
    unitId?: string; 
    agentId?: string; 
    startTime?: Date; 
    endTime?: Date;
    status?: string[];
  }): Promise<Array<{
    id: string;
    unitId: string;
    unitNumber: string;
    propertyId: string;
    propertyName: string;
    startTimeUtc: Date;
    endTimeUtc: Date;
    status: string;
    prospectId: string | null;
    prospectName: string | null;
    prospectPhone: string | null;
    prospectEmail: string | null;
    agentId: string | null;
    agentName: string | null;
    conversationState: string | null;
    softLockExpiresAt: Date | null;
  }>> {
    const conditions = [];
    
    const statusFilter = filters?.status || ["SOFT_LOCK", "BOOKED"];
    conditions.push(inArray(availabilityCache.status, statusFilter as any));
    
    if (filters?.unitId) {
      conditions.push(eq(availabilityCache.unitId, filters.unitId));
    }
    if (filters?.startTime) {
      conditions.push(gte(availabilityCache.startTimeUtc, filters.startTime));
    }
    if (filters?.endTime) {
      conditions.push(lte(availabilityCache.endTimeUtc, filters.endTime));
    }

    const baseQuery = db
      .select({
        id: availabilityCache.id,
        unitId: availabilityCache.unitId,
        unitNumber: units.unitNumber,
        propertyId: units.propertyId,
        propertyName: properties.name,
        startTimeUtc: availabilityCache.startTimeUtc,
        endTimeUtc: availabilityCache.endTimeUtc,
        status: availabilityCache.status,
        lockExpiresAt: availabilityCache.lockExpiresAt,
      })
      .from(availabilityCache)
      .innerJoin(units, eq(availabilityCache.unitId, units.id))
      .innerJoin(properties, eq(units.propertyId, properties.id))
      .where(and(...conditions))
      .orderBy(availabilityCache.startTimeUtc);

    const slots = await baseQuery;

    const results = await Promise.all(slots.map(async (slot) => {
      let prospectId: string | null = null;
      let prospectName: string | null = null;
      let prospectPhone: string | null = null;
      let prospectEmail: string | null = null;
      let agentId: string | null = null;
      let agentName: string | null = null;
      let conversationState: string | null = null;
      let softLockExpiresAt: Date | null = slot.lockExpiresAt;

      const [softLock] = await db
        .select()
        .from(softLocks)
        .where(eq(softLocks.slotId, slot.id))
        .limit(1);

      if (softLock) {
        prospectId = softLock.prospectId;
        softLockExpiresAt = softLock.expiresAt;
        
        const [lead] = await db
          .select()
          .from(leadConversations)
          .where(eq(leadConversations.prospectId, softLock.prospectId))
          .limit(1);
        
        if (lead) {
          prospectName = lead.prospectName;
          prospectPhone = lead.prospectPhone;
          prospectEmail = lead.prospectEmail;
          conversationState = lead.currentState;
          agentId = lead.assignedAgentId;
          
          if (lead.assignedAgentId) {
            const [agent] = await db
              .select()
              .from(agents)
              .where(eq(agents.id, lead.assignedAgentId))
              .limit(1);
            agentName = agent?.name || null;
          }
        }
      } else if (slot.status === "BOOKED") {
        const [lead] = await db
          .select()
          .from(leadConversations)
          .where(eq(leadConversations.lastSlotOfferedId, slot.id))
          .limit(1);
        
        if (lead) {
          prospectId = lead.prospectId;
          prospectName = lead.prospectName;
          prospectPhone = lead.prospectPhone;
          prospectEmail = lead.prospectEmail;
          conversationState = lead.currentState;
          agentId = lead.assignedAgentId;
          
          if (lead.assignedAgentId) {
            const [agent] = await db
              .select()
              .from(agents)
              .where(eq(agents.id, lead.assignedAgentId))
              .limit(1);
            agentName = agent?.name || null;
          }
        }
      }

      return {
        id: slot.id,
        unitId: slot.unitId,
        unitNumber: slot.unitNumber,
        propertyId: slot.propertyId,
        propertyName: slot.propertyName,
        startTimeUtc: slot.startTimeUtc,
        endTimeUtc: slot.endTimeUtc,
        status: slot.status,
        prospectId,
        prospectName,
        prospectPhone,
        prospectEmail,
        agentId,
        agentName,
        conversationState,
        softLockExpiresAt,
      };
    }));

    let filteredResults = results;
    if (filters?.propertyId) {
      filteredResults = filteredResults.filter(r => r.propertyId === filters.propertyId);
    }
    if (filters?.agentId) {
      filteredResults = filteredResults.filter(r => r.agentId === filters.agentId);
    }

    return filteredResults;
  }
}

export const storage = new DbStorage();
