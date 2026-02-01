import { 
  type Property, type InsertProperty,
  type Unit, type InsertUnit,
  type Agent, type InsertAgent,
  type AvailabilityCache, type InsertAvailabilityCache,
  type ActiveNegotiation, type InsertActiveNegotiation,
  type LeadConversation, type InsertLeadConversation,
  type Message, type InsertMessage,
  properties, units, agents, availabilityCache, activeNegotiations, leadConversations, messages
} from "@shared/schema";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { eq, and, gte, lte, sql, desc } from "drizzle-orm";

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
  getAvailabilityForUnit(unitId: string, startTime: Date, endTime: Date): Promise<AvailabilityCache[]>;
  expireSoftLocks(): Promise<void>;
  deleteAvailabilityEntry(id: string): Promise<boolean>;
  
  createActiveNegotiation(negotiation: InsertActiveNegotiation): Promise<ActiveNegotiation>;
  getActiveNegotiations(unitId?: string): Promise<ActiveNegotiation[]>;
  getActiveNegotiationById(id: string): Promise<ActiveNegotiation | undefined>;
  expireActiveNegotiations(): Promise<void>;
  deleteActiveNegotiation(id: string): Promise<boolean>;
  deleteAvailabilityBySoftLockSource(unitId: string, startTimeUtc: Date, source: string): Promise<boolean>;
  
  createOrUpdateLeadConversation(conversation: InsertLeadConversation): Promise<LeadConversation>;
  getLeadConversation(prospectId: string): Promise<LeadConversation | undefined>;
  getLeadConversationById(id: string): Promise<LeadConversation | undefined>;
  getLeadConversations(filters?: { source?: string; state?: string }): Promise<LeadConversation[]>;
  updateLeadConversationState(prospectId: string, state: string, writeBackSuccess?: number): Promise<void>;
  
  createMessage(message: InsertMessage): Promise<Message>;
  getMessagesForConversation(conversationId: string): Promise<Message[]>;
  
  getPropertyWithVacancyCounts(): Promise<Array<Property & { vacantCount: number; totalCount: number }>>;
  getLeadStats(): Promise<{ bySource: Record<string, number>; byState: Record<string, number>; total: number }>;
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

  async expireSoftLocks(): Promise<void> {
    await db
      .delete(availabilityCache)
      .where(
        and(
          eq(availabilityCache.status, "SOFT_LOCK"),
          lte(availabilityCache.expiresAtUtc, sql`NOW()`)
        )
      );
  }

  async deleteAvailabilityEntry(id: string): Promise<boolean> {
    const result = await db.delete(availabilityCache).where(eq(availabilityCache.id, id)).returning();
    return result.length > 0;
  }

  async createActiveNegotiation(negotiation: InsertActiveNegotiation): Promise<ActiveNegotiation> {
    const [result] = await db.insert(activeNegotiations).values(negotiation).returning();
    return result;
  }

  async getActiveNegotiations(unitId?: string): Promise<ActiveNegotiation[]> {
    if (unitId) {
      return await db.select().from(activeNegotiations).where(eq(activeNegotiations.unitId, unitId));
    }
    return await db.select().from(activeNegotiations);
  }

  async expireActiveNegotiations(): Promise<void> {
    await db
      .delete(activeNegotiations)
      .where(lte(activeNegotiations.expiresAtUtc, sql`NOW()`));
  }

  async deleteActiveNegotiation(id: string): Promise<boolean> {
    const result = await db.delete(activeNegotiations).where(eq(activeNegotiations.id, id)).returning();
    return result.length > 0;
  }

  async getActiveNegotiationById(id: string): Promise<ActiveNegotiation | undefined> {
    const [result] = await db.select().from(activeNegotiations).where(eq(activeNegotiations.id, id));
    return result;
  }

  async deleteAvailabilityBySoftLockSource(unitId: string, startTimeUtc: Date, source: string): Promise<boolean> {
    const result = await db
      .delete(availabilityCache)
      .where(
        and(
          eq(availabilityCache.unitId, unitId),
          eq(availabilityCache.startTimeUtc, startTimeUtc),
          eq(availabilityCache.source, source)
        )
      )
      .returning();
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

  async getLeadConversations(filters?: { source?: string; state?: string }): Promise<LeadConversation[]> {
    let query = db.select().from(leadConversations);
    const conditions = [];
    
    if (filters?.source) {
      conditions.push(eq(leadConversations.source, filters.source as any));
    }
    if (filters?.state) {
      conditions.push(eq(leadConversations.currentState, filters.state as any));
    }
    
    if (conditions.length > 0) {
      return await db.select().from(leadConversations).where(and(...conditions)).orderBy(desc(leadConversations.updatedAt));
    }
    
    return await db.select().from(leadConversations).orderBy(desc(leadConversations.updatedAt));
  }

  async updateLeadConversationState(prospectId: string, state: string, writeBackSuccess?: number): Promise<void> {
    const updateData: any = { currentState: state, updatedAt: new Date() };
    if (writeBackSuccess !== undefined) {
      updateData.writeBackSuccess = writeBackSuccess;
    }
    await db.update(leadConversations).set(updateData).where(eq(leadConversations.prospectId, prospectId));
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
        createdAt: properties.createdAt,
        vacantCount: sql<number>`COUNT(CASE WHEN ${units.status} = 'Vacant' THEN 1 END)`,
        totalCount: sql<number>`COUNT(${units.id})`,
      })
      .from(properties)
      .leftJoin(units, eq(properties.id, units.propertyId))
      .groupBy(properties.id);

    return result.map(row => ({
      ...row,
      vacantCount: Number(row.vacantCount),
      totalCount: Number(row.totalCount),
    }));
  }
}

export const storage = new DbStorage();
