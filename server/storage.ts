import { 
  type Property, type InsertProperty,
  type Unit, type InsertUnit,
  type Agent, type InsertAgent,
  type AvailabilityCache, type InsertAvailabilityCache,
  type ActiveNegotiation, type InsertActiveNegotiation,
  type LeadConversation, type InsertLeadConversation,
  properties, units, agents, availabilityCache, activeNegotiations, leadConversations
} from "@shared/schema";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { eq, and, gte, lte, sql } from "drizzle-orm";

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
  updateLeadConversationState(prospectId: string, state: string, writeBackSuccess?: number): Promise<void>;
  
  getPropertyWithVacancyCounts(): Promise<Array<Property & { vacantCount: number; totalCount: number }>>;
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

  async updateLeadConversationState(prospectId: string, state: string, writeBackSuccess?: number): Promise<void> {
    const updateData: any = { currentState: state, updatedAt: new Date() };
    if (writeBackSuccess !== undefined) {
      updateData.writeBackSuccess = writeBackSuccess;
    }
    await db.update(leadConversations).set(updateData).where(eq(leadConversations.prospectId, prospectId));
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
