import { 
  type Property, type InsertProperty,
  type Unit, type InsertUnit,
  type Agent, type InsertAgent,
  type AgentPropertyAssignment, type InsertAgentPropertyAssignment,
  type AvailabilityCache, type InsertAvailabilityCache,
  type SoftLock, type InsertSoftLock,
  type LeadConversation, type InsertLeadConversation,
  type Message, type InsertMessage,
  type ActionLog, type InsertActionLog,
  type Tenant,
  type ChatSession, type InsertChatSession,
  type AIToolPermission, type InsertAIToolPermission,
  type ContactSubmission, type InsertContactSubmission,
  type TenantSettings,
  DEFAULT_TENANT_SETTINGS,
  properties, units, agents, agentPropertyAssignments, availabilityCache, softLocks, leadConversations, messages, actionLogs, tenants, chatSessions, aiToolPermissions, contactSubmissions
} from "@shared/schema";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { eq, and, or, gte, lte, sql, desc, inArray, ilike } from "drizzle-orm";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set");
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db = drizzle(pool);

// ============================================================================
// STORAGE INTERFACE & IMPLEMENTATION
// ============================================================================
// All database operations go through this interface. Key design notes:
//
// - getAppointments uses leftJoin on units because unitId is nullable in
//   availability_cache (property-level bookings have unitId = null). An
//   innerJoin would exclude all property-level bookings.
//
// - unitId filter in getAppointments is retained for backward compatibility
//   but most queries will filter by propertyId or agentId instead.
//
// - getPropertyWithVacancyCounts uses a single aggregate query (not N+1)
//   to count vacant/total units per property.
// ============================================================================

export interface IStorage {
  getTenant(tenantId: string): Promise<Tenant | undefined>;
  updateTenantTemplate(tenantId: string, template: string): Promise<Tenant | undefined>;
  getTenantSettings(tenantId: string): Promise<TenantSettings>;
  updateTenantSettings(tenantId: string, settings: Partial<TenantSettings>): Promise<TenantSettings>;
  updateTenantName(tenantId: string, name: string): Promise<Tenant | undefined>;

  createProperty(property: InsertProperty): Promise<Property>;
  getProperties(tenantId: string): Promise<Property[]>;
  getProperty(tenantId: string, id: string): Promise<Property | undefined>;
  updatePropertyPhotos(tenantId: string, id: string, photos: string[]): Promise<Property | undefined>;
  updatePropertyDetails(tenantId: string, id: string, details: { headline?: string | null; publicDescription?: string | null }): Promise<Property | undefined>;
  togglePropertyPublished(tenantId: string, id: string, isPublished: string): Promise<Property | undefined>;
  
  createUnit(unit: InsertUnit): Promise<Unit>;
  getUnits(tenantId: string, propertyId?: string): Promise<Unit[]>;
  getUnit(tenantId: string, id: string): Promise<Unit | undefined>;
  updateUnitStatus(id: string, status: "Vacant" | "Occupied" | "Notice"): Promise<void>;
  updateUnitAgent(id: string, agentId: string | null): Promise<Unit | undefined>;
  updateUnitPhotos(tenantId: string, id: string, photos: string[]): Promise<Unit | undefined>;
  updateUnitDetails(tenantId: string, id: string, details: { headline?: string | null; publicDescription?: string | null }): Promise<Unit | undefined>;
  toggleUnitPublished(tenantId: string, id: string, isPublished: string): Promise<Unit | undefined>;
  
  createAgent(agent: InsertAgent): Promise<Agent>;
  getAgent(tenantId: string, id: string): Promise<Agent | undefined>;
  getAgentByIdForAuth(id: string): Promise<Agent | undefined>;
  getAgents(tenantId: string, propertyId?: string): Promise<Agent[]>;
  updateAgent(tenantId: string, id: string, data: Partial<Pick<Agent, "firstName" | "lastName" | "email" | "phone" | "role">>): Promise<Agent | undefined>;
  updateAgentSchedule(tenantId: string, id: string, workSchedule: Record<string, { start: string; end: string; enabled: boolean }>): Promise<Agent | undefined>;
  deleteAgent(tenantId: string, id: string): Promise<boolean>;
  assignAgentToProperty(assignment: InsertAgentPropertyAssignment): Promise<AgentPropertyAssignment>;
  unassignAgentFromProperty(tenantId: string, agentId: string, propertyId: string): Promise<boolean>;
  getAgentPropertyAssignments(tenantId: string, agentId: string): Promise<Array<AgentPropertyAssignment & { propertyName: string; propertyAddress: string }>>;
  
  createAvailabilityEntry(entry: InsertAvailabilityCache): Promise<AvailabilityCache>;
  getAvailabilityEntryById(id: string): Promise<AvailabilityCache | undefined>;
  getAvailabilityForProperty(tenantId: string, propertyId: string, startTime: Date, endTime: Date): Promise<AvailabilityCache[]>;
  getBookedSlotsForProperty(tenantId: string, propertyId: string, startTime: Date, endTime: Date): Promise<AvailabilityCache[]>;
  updateAvailabilityEntryStatus(id: string, status: "AVAILABLE" | "SOFT_LOCK" | "BOOKED" | "PMS_BLOCKED"): Promise<void>;
  expireSlotLocks(): Promise<void>;
  deleteAvailabilityEntry(id: string): Promise<boolean>;
  
  createSoftLock(lock: InsertSoftLock): Promise<SoftLock>;
  getSoftLocks(tenantId: string, slotId?: string): Promise<SoftLock[]>;
  getSoftLockById(id: string): Promise<SoftLock | undefined>;
  getSoftLocksByProspectId(prospectId: string): Promise<SoftLock[]>;
  getExpiredSoftLocks(): Promise<SoftLock[]>;
  expireSoftLocks(): Promise<void>;
  deleteSoftLock(id: string): Promise<boolean>;
  
  createOrUpdateLeadConversation(conversation: InsertLeadConversation): Promise<LeadConversation>;
  getLeadConversation(prospectId: string): Promise<LeadConversation | undefined>;
  getLeadConversationById(tenantId: string, id: string): Promise<LeadConversation | undefined>;
  getLeadConversations(tenantId: string, filters?: { source?: string; state?: string; disposition?: string }): Promise<LeadConversation[]>;
  updateLeadConversationState(prospectId: string, state: string, pmsSyncStatus?: string): Promise<void>;
  updateLeadDisposition(id: string, disposition: string): Promise<void>;
  
  createMessage(message: InsertMessage): Promise<Message>;
  getMessagesForConversation(tenantId: string, conversationId: string): Promise<Message[]>;
  
  createActionLog(log: InsertActionLog): Promise<ActionLog>;
  getActionLogs(tenantId: string, filters?: { actorId?: string; action?: string; since?: Date }): Promise<ActionLog[]>;
  getActionLogCount(action: string, actorId: string, since: Date): Promise<number>;
  
  getPropertyWithVacancyCounts(tenantId: string): Promise<Array<Property & { vacantCount: number; totalCount: number }>>;
  getLeadStats(tenantId: string): Promise<{ bySource: Record<string, number>; byState: Record<string, number>; total: number }>;
  
  confirmBookingTransaction(slotId: string, softLockId: string, prospectId: string): Promise<void>;
  
  getAvailabilityForTenant(tenantId: string, startTime: Date, endTime: Date): Promise<AvailabilityCache[]>;
  
  getPublishedProperties(tenantId: string): Promise<Property[]>;
  getPublishedPropertyById(propertyId: string): Promise<Property | undefined>;
  resolveProperty(tenantId: string, propertyIdOrName: string): Promise<Property | undefined>;
  getPublishedUnitsForProperty(propertyId: string): Promise<Unit[]>;
  getPublishedUnitById(unitId: string): Promise<Unit | undefined>;
  searchPublishedUnits(tenantId: string, filters: { city?: string; state?: string; minBedrooms?: number; maxBedrooms?: number; maxRent?: number; minRent?: number; propertyId?: string }): Promise<Array<Unit & { propertyName: string; propertyAddress: string }>>;

  getPortfolioSummary(tenantId: string): Promise<{
    cities: Array<{ city: string; state: string; propertyCount: number; vacantUnits: number }>;
    totalProperties: number;
    totalUnits: number;
    totalVacant: number;
    rentRange: { min: number; max: number };
    bedroomBreakdown: Record<string, number>;
  }>;

  createChatSession(session: InsertChatSession): Promise<ChatSession>;
  getChatSession(id: string): Promise<ChatSession | undefined>;
  updateChatSession(id: string, updates: { messageHistory?: Array<{ role: string; content: string }>; conversationId?: string; prospectId?: string }): Promise<ChatSession | undefined>;

  findLeadConversationsByContact(tenantId: string, phone?: string, email?: string): Promise<LeadConversation[]>;
  
  getAIToolPermissions(tenantId: string): Promise<AIToolPermission[]>;
  getAIToolPermission(tenantId: string, taskName: string): Promise<AIToolPermission | undefined>;
  upsertAIToolPermission(tenantId: string, taskName: string, enabled: boolean): Promise<AIToolPermission>;

  createContactSubmission(submission: InsertContactSubmission): Promise<ContactSubmission>;
  
  getAppointments(tenantId: string, filters?: { 
    propertyId?: string; 
    unitId?: string; 
    agentId?: string; 
    startTime?: Date; 
    endTime?: Date;
    status?: string[];
  }): Promise<Array<{
    id: string;
    unitId: string | null;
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
  async getTenant(tenantId: string): Promise<Tenant | undefined> {
    const [result] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    return result;
  }

  async updateTenantTemplate(tenantId: string, template: string): Promise<Tenant | undefined> {
    const [result] = await db.update(tenants).set({ publicTemplate: template, updatedAt: new Date() }).where(eq(tenants.id, tenantId)).returning();
    return result;
  }

  async getTenantSettings(tenantId: string): Promise<TenantSettings> {
    const tenant = await this.getTenant(tenantId);
    if (!tenant) return { ...DEFAULT_TENANT_SETTINGS };
    return { ...DEFAULT_TENANT_SETTINGS, ...(tenant.settings as TenantSettings || {}) };
  }

  async updateTenantSettings(tenantId: string, newSettings: Partial<TenantSettings>): Promise<TenantSettings> {
    const current = await this.getTenantSettings(tenantId);
    const merged = { ...current, ...newSettings };
    await db.update(tenants).set({ settings: merged as Record<string, unknown>, updatedAt: new Date() }).where(eq(tenants.id, tenantId));
    return merged;
  }

  async updateTenantName(tenantId: string, name: string): Promise<Tenant | undefined> {
    const [result] = await db.update(tenants).set({ name, updatedAt: new Date() }).where(eq(tenants.id, tenantId)).returning();
    return result;
  }

  async createProperty(property: InsertProperty): Promise<Property> {
    const [result] = await db.insert(properties).values(property).returning();
    return result;
  }

  async getProperties(tenantId: string): Promise<Property[]> {
    return await db.select().from(properties).where(eq(properties.tenantId, tenantId));
  }

  async getProperty(tenantId: string, id: string): Promise<Property | undefined> {
    const [result] = await db.select().from(properties).where(and(eq(properties.tenantId, tenantId), eq(properties.id, id)));
    return result;
  }

  async updatePropertyPhotos(tenantId: string, id: string, photos: string[]): Promise<Property | undefined> {
    const [result] = await db.update(properties).set({ photos }).where(and(eq(properties.tenantId, tenantId), eq(properties.id, id))).returning();
    return result;
  }

  async updatePropertyDetails(tenantId: string, id: string, details: { headline?: string | null; publicDescription?: string | null }): Promise<Property | undefined> {
    const [result] = await db.update(properties).set(details).where(and(eq(properties.tenantId, tenantId), eq(properties.id, id))).returning();
    return result;
  }

  async togglePropertyPublished(tenantId: string, id: string, isPublished: string): Promise<Property | undefined> {
    const [result] = await db.update(properties).set({ isPublished }).where(and(eq(properties.tenantId, tenantId), eq(properties.id, id))).returning();
    return result;
  }

  async createUnit(unit: InsertUnit): Promise<Unit> {
    const [result] = await db.insert(units).values(unit).returning();
    return result;
  }

  async getUnits(tenantId: string, propertyId?: string): Promise<Unit[]> {
    const conditions = [eq(units.tenantId, tenantId)];
    if (propertyId) {
      conditions.push(eq(units.propertyId, propertyId));
    }
    return await db.select().from(units).where(and(...conditions));
  }

  async getUnit(tenantId: string, id: string): Promise<Unit | undefined> {
    const [result] = await db.select().from(units).where(and(eq(units.tenantId, tenantId), eq(units.id, id)));
    return result;
  }

  async updateUnitStatus(id: string, status: "Vacant" | "Occupied" | "Notice"): Promise<void> {
    await db.update(units).set({ status }).where(eq(units.id, id));
  }

  async updateUnitAgent(id: string, agentId: string | null): Promise<Unit | undefined> {
    const [result] = await db.update(units).set({ assignedAgentId: agentId }).where(eq(units.id, id)).returning();
    return result;
  }

  async updateUnitPhotos(tenantId: string, id: string, photos: string[]): Promise<Unit | undefined> {
    const [result] = await db.update(units).set({ photos }).where(and(eq(units.tenantId, tenantId), eq(units.id, id))).returning();
    return result;
  }

  async updateUnitDetails(tenantId: string, id: string, details: { headline?: string | null; publicDescription?: string | null }): Promise<Unit | undefined> {
    const [result] = await db.update(units).set(details).where(and(eq(units.tenantId, tenantId), eq(units.id, id))).returning();
    return result;
  }

  async toggleUnitPublished(tenantId: string, id: string, isPublished: string): Promise<Unit | undefined> {
    const [result] = await db.update(units).set({ isPublished }).where(and(eq(units.tenantId, tenantId), eq(units.id, id))).returning();
    return result;
  }

  async createAgent(agent: InsertAgent): Promise<Agent> {
    const [result] = await db.insert(agents).values(agent).returning();
    return result;
  }

  async getAgent(tenantId: string, id: string): Promise<Agent | undefined> {
    const [result] = await db.select().from(agents).where(and(eq(agents.tenantId, tenantId), eq(agents.id, id)));
    return result;
  }

  async getAgentByIdForAuth(id: string): Promise<Agent | undefined> {
    const [result] = await db.select().from(agents).where(eq(agents.id, id));
    return result;
  }

  async getAgents(tenantId: string, propertyId?: string): Promise<Agent[]> {
    if (propertyId) {
      const rows = await db
        .select({ agent: agents })
        .from(agents)
        .innerJoin(agentPropertyAssignments, eq(agents.id, agentPropertyAssignments.agentId))
        .where(and(
          eq(agents.tenantId, tenantId),
          eq(agentPropertyAssignments.propertyId, propertyId)
        ));
      return rows.map(r => r.agent);
    }
    return await db.select().from(agents).where(eq(agents.tenantId, tenantId));
  }

  async updateAgent(tenantId: string, id: string, data: Partial<Pick<Agent, "firstName" | "lastName" | "email" | "phone" | "role">>): Promise<Agent | undefined> {
    const [result] = await db.update(agents).set(data).where(and(eq(agents.tenantId, tenantId), eq(agents.id, id))).returning();
    return result;
  }

  async updateAgentSchedule(tenantId: string, id: string, workSchedule: Record<string, { start: string; end: string; enabled: boolean }>): Promise<Agent | undefined> {
    const [result] = await db.update(agents).set({ workSchedule }).where(and(eq(agents.tenantId, tenantId), eq(agents.id, id))).returning();
    return result;
  }

  async deleteAgent(tenantId: string, id: string): Promise<boolean> {
    const result = await db.delete(agents).where(and(eq(agents.tenantId, tenantId), eq(agents.id, id))).returning();
    return result.length > 0;
  }

  async assignAgentToProperty(assignment: InsertAgentPropertyAssignment): Promise<AgentPropertyAssignment> {
    const [result] = await db.insert(agentPropertyAssignments).values(assignment).onConflictDoNothing().returning();
    if (!result) {
      const [existing] = await db.select().from(agentPropertyAssignments).where(and(
        eq(agentPropertyAssignments.agentId, assignment.agentId),
        eq(agentPropertyAssignments.propertyId, assignment.propertyId)
      ));
      return existing;
    }
    return result;
  }

  async unassignAgentFromProperty(tenantId: string, agentId: string, propertyId: string): Promise<boolean> {
    const result = await db.delete(agentPropertyAssignments).where(and(
      eq(agentPropertyAssignments.tenantId, tenantId),
      eq(agentPropertyAssignments.agentId, agentId),
      eq(agentPropertyAssignments.propertyId, propertyId)
    )).returning();
    return result.length > 0;
  }

  async getAgentPropertyAssignments(tenantId: string, agentId: string): Promise<Array<AgentPropertyAssignment & { propertyName: string; propertyAddress: string }>> {
    const rows = await db
      .select({
        id: agentPropertyAssignments.id,
        tenantId: agentPropertyAssignments.tenantId,
        agentId: agentPropertyAssignments.agentId,
        propertyId: agentPropertyAssignments.propertyId,
        createdAt: agentPropertyAssignments.createdAt,
        propertyName: properties.name,
        propertyAddress: properties.address,
      })
      .from(agentPropertyAssignments)
      .innerJoin(properties, eq(agentPropertyAssignments.propertyId, properties.id))
      .where(and(
        eq(agentPropertyAssignments.tenantId, tenantId),
        eq(agentPropertyAssignments.agentId, agentId)
      ));
    return rows;
  }

  async createAvailabilityEntry(entry: InsertAvailabilityCache): Promise<AvailabilityCache> {
    const [result] = await db.insert(availabilityCache).values(entry).returning();
    return result;
  }

  async getAvailabilityEntryById(id: string): Promise<AvailabilityCache | undefined> {
    const [result] = await db.select().from(availabilityCache).where(eq(availabilityCache.id, id));
    return result;
  }

  async getAvailabilityForProperty(tenantId: string, propertyId: string, startTime: Date, endTime: Date): Promise<AvailabilityCache[]> {
    return await db
      .select()
      .from(availabilityCache)
      .where(
        and(
          eq(availabilityCache.tenantId, tenantId),
          eq(availabilityCache.propertyId, propertyId),
          lte(availabilityCache.startTimeUtc, endTime),
          gte(availabilityCache.endTimeUtc, startTime)
        )
      );
  }

  async getBookedSlotsForProperty(tenantId: string, propertyId: string, startTime: Date, endTime: Date): Promise<AvailabilityCache[]> {
    return await db
      .select()
      .from(availabilityCache)
      .where(
        and(
          eq(availabilityCache.tenantId, tenantId),
          eq(availabilityCache.propertyId, propertyId),
          or(
            eq(availabilityCache.status, "BOOKED"),
            eq(availabilityCache.status, "SOFT_LOCK"),
            eq(availabilityCache.status, "PMS_BLOCKED")
          ),
          lte(availabilityCache.startTimeUtc, endTime),
          gte(availabilityCache.endTimeUtc, startTime)
        )
      );
  }

  async getAvailabilityForTenant(tenantId: string, startTime: Date, endTime: Date): Promise<AvailabilityCache[]> {
    return await db
      .select()
      .from(availabilityCache)
      .where(
        and(
          eq(availabilityCache.tenantId, tenantId),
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

  async getSoftLocks(tenantId: string, slotId?: string): Promise<SoftLock[]> {
    const conditions = [eq(softLocks.tenantId, tenantId)];
    if (slotId) {
      conditions.push(eq(softLocks.slotId, slotId));
    }
    return await db.select().from(softLocks).where(and(...conditions));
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

  async getLeadConversationById(tenantId: string, id: string): Promise<LeadConversation | undefined> {
    const [result] = await db.select().from(leadConversations).where(and(eq(leadConversations.tenantId, tenantId), eq(leadConversations.id, id)));
    return result;
  }

  async getLeadConversations(tenantId: string, filters?: { source?: string; state?: string; disposition?: string }): Promise<LeadConversation[]> {
    const conditions = [eq(leadConversations.tenantId, tenantId)];
    
    if (filters?.source) {
      conditions.push(eq(leadConversations.source, filters.source as any));
    }
    if (filters?.state) {
      conditions.push(eq(leadConversations.currentState, filters.state as any));
    }
    if (filters?.disposition) {
      conditions.push(eq(leadConversations.disposition, filters.disposition as any));
    }
    
    return await db.select().from(leadConversations).where(and(...conditions)).orderBy(desc(leadConversations.updatedAt));
  }

  async updateLeadConversationState(prospectId: string, state: string, pmsSyncStatus?: string): Promise<void> {
    const updateData: any = { currentState: state, updatedAt: new Date() };
    if (pmsSyncStatus !== undefined) {
      updateData.pmsSyncStatus = pmsSyncStatus;
    }
    await db.update(leadConversations).set(updateData).where(eq(leadConversations.prospectId, prospectId));
  }

  async findLeadConversationsByContact(tenantId: string, phone?: string, email?: string): Promise<LeadConversation[]> {
    const conditions = [eq(leadConversations.tenantId, tenantId)];
    const contactConditions = [];
    if (phone) {
      contactConditions.push(eq(leadConversations.prospectPhone, phone));
    }
    if (email) {
      contactConditions.push(eq(leadConversations.prospectEmail, email));
    }
    if (contactConditions.length === 0) {
      return [];
    }
    conditions.push(or(...contactConditions)!);
    return await db.select().from(leadConversations).where(and(...conditions)).orderBy(desc(leadConversations.updatedAt));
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

  async getMessagesForConversation(tenantId: string, conversationId: string): Promise<Message[]> {
    return await db.select().from(messages).where(and(eq(messages.tenantId, tenantId), eq(messages.conversationId, conversationId))).orderBy(messages.createdAt);
  }

  async getLeadStats(tenantId: string): Promise<{ bySource: Record<string, number>; byState: Record<string, number>; total: number }> {
    const leads = await db.select().from(leadConversations).where(eq(leadConversations.tenantId, tenantId));
    const bySource: Record<string, number> = {};
    const byState: Record<string, number> = {};
    
    leads.forEach(lead => {
      bySource[lead.source] = (bySource[lead.source] || 0) + 1;
      byState[lead.currentState] = (byState[lead.currentState] || 0) + 1;
    });
    
    return { bySource, byState, total: leads.length };
  }

  async getPropertyWithVacancyCounts(tenantId: string): Promise<Array<Property & { vacantCount: number; totalCount: number }>> {
    const result = await db
      .select({
        id: properties.id,
        name: properties.name,
        address: properties.address,
        timezone: properties.timezone,
        headline: properties.headline,
        publicDescription: properties.publicDescription,
        photos: properties.photos,
        isPublished: properties.isPublished,
        metadata: properties.metadata,
        createdAt: properties.createdAt,
        tenantId: properties.tenantId,
        vacantCount: sql<number>`COUNT(CASE WHEN ${units.status} = 'Vacant' THEN 1 END)`,
        totalCount: sql<number>`COUNT(${units.id})`,
      })
      .from(properties)
      .leftJoin(units, eq(properties.id, units.propertyId))
      .where(eq(properties.tenantId, tenantId))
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

  async getActionLogs(tenantId: string, filters?: { actorId?: string; action?: string; since?: Date }): Promise<ActionLog[]> {
    const conditions = [eq(actionLogs.tenantId, tenantId)];
    
    if (filters?.actorId) {
      conditions.push(eq(actionLogs.actorId, filters.actorId));
    }
    if (filters?.action) {
      conditions.push(eq(actionLogs.action, filters.action));
    }
    if (filters?.since) {
      conditions.push(gte(actionLogs.createdAt, filters.since));
    }
    
    return await db.select().from(actionLogs).where(and(...conditions)).orderBy(desc(actionLogs.createdAt)).limit(100);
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

  async getAppointments(tenantId: string, filters?: { 
    propertyId?: string; 
    unitId?: string; 
    agentId?: string; 
    startTime?: Date; 
    endTime?: Date;
    status?: string[];
  }): Promise<Array<{
    id: string;
    unitId: string | null;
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
    const conditions = [eq(availabilityCache.tenantId, tenantId)];
    
    const statusFilter = filters?.status || ["SOFT_LOCK", "BOOKED"];
    conditions.push(inArray(availabilityCache.status, statusFilter as any));
    
    if (filters?.propertyId) {
      conditions.push(eq(availabilityCache.propertyId, filters.propertyId));
    }
    if (filters?.unitId) {
      conditions.push(eq(availabilityCache.unitId, filters.unitId));
    }
    if (filters?.agentId) {
      conditions.push(eq(availabilityCache.agentId, filters.agentId));
    }
    if (filters?.startTime) {
      conditions.push(gte(availabilityCache.startTimeUtc, filters.startTime));
    }
    if (filters?.endTime) {
      conditions.push(lte(availabilityCache.endTimeUtc, filters.endTime));
    }

    // leftJoin on units is critical: property-level bookings have unitId = null,
    // so an innerJoin would silently drop them from results.
    // leftJoin on properties ensures we always get property name even if
    // the availability entry lacks a unit reference.
    const baseQuery = db
      .select({
        id: availabilityCache.id,
        unitId: availabilityCache.unitId,
        unitNumber: units.unitNumber,
        propertyId: availabilityCache.propertyId,
        propertyName: properties.name,
        startTimeUtc: availabilityCache.startTimeUtc,
        endTimeUtc: availabilityCache.endTimeUtc,
        status: availabilityCache.status,
        lockExpiresAt: availabilityCache.lockExpiresAt,
        agentId: availabilityCache.agentId,
      })
      .from(availabilityCache)
      .leftJoin(units, eq(availabilityCache.unitId, units.id))
      .leftJoin(properties, eq(availabilityCache.propertyId, properties.id))
      .where(and(...conditions))
      .orderBy(availabilityCache.startTimeUtc);

    const slots = await baseQuery;

    const results = await Promise.all(slots.map(async (slot) => {
      let prospectId: string | null = null;
      let prospectName: string | null = null;
      let prospectPhone: string | null = null;
      let prospectEmail: string | null = null;
      let agentId: string | null = slot.agentId || null;
      let agentName: string | null = null;
      let conversationState: string | null = null;
      let softLockExpiresAt: Date | null = slot.lockExpiresAt;

      if (agentId) {
        const [agent] = await db.select().from(agents).where(eq(agents.id, agentId)).limit(1);
        agentName = agent ? `${agent.firstName} ${agent.lastName}` : null;
      }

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
            agentName = agent ? `${agent.firstName} ${agent.lastName}` : null;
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
            agentName = agent ? `${agent.firstName} ${agent.lastName}` : null;
          }
        }
      }

      return {
        id: slot.id,
        unitId: slot.unitId || null,
        unitNumber: slot.unitNumber || '',
        propertyId: slot.propertyId || '',
        propertyName: slot.propertyName || '',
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

  async getPublishedProperties(tenantId: string): Promise<Property[]> {
    return await db.select().from(properties).where(and(eq(properties.tenantId, tenantId), eq(properties.isPublished, "true")));
  }

  async getPublishedPropertyById(propertyId: string): Promise<Property | undefined> {
    const [result] = await db.select().from(properties).where(and(eq(properties.id, propertyId), eq(properties.isPublished, "true")));
    return result;
  }

  async resolveProperty(tenantId: string, propertyIdOrName: string): Promise<Property | undefined> {
    const byId = await this.getPublishedPropertyById(propertyIdOrName);
    if (byId && byId.tenantId === tenantId) return byId;

    const [byName] = await db.select().from(properties).where(
      and(eq(properties.tenantId, tenantId), eq(properties.isPublished, "true"), ilike(properties.name, propertyIdOrName))
    );
    return byName;
  }

  async getPublishedUnitsForProperty(propertyId: string): Promise<Unit[]> {
    return await db.select().from(units).where(and(eq(units.propertyId, propertyId), eq(units.isPublished, "true")));
  }

  async getPublishedUnitById(unitId: string): Promise<Unit | undefined> {
    const [result] = await db.select().from(units).where(and(eq(units.id, unitId), eq(units.isPublished, "true")));
    return result;
  }

  async searchPublishedUnits(tenantId: string, filters: { city?: string; state?: string; minBedrooms?: number; maxBedrooms?: number; maxRent?: number; minRent?: number; propertyId?: string }): Promise<Array<Unit & { propertyName: string; propertyAddress: string }>> {
    const allProperties = await this.getPublishedProperties(tenantId);
    const results: Array<Unit & { propertyName: string; propertyAddress: string }> = [];

    for (const property of allProperties) {
      if (filters.city && !property.address.toLowerCase().includes(filters.city.toLowerCase())) continue;
      if (filters.state) {
        const addressParts = property.address.split(',').map(p => p.trim());
        const stateZip = addressParts[addressParts.length - 1] || '';
        const stateAbbr = stateZip.split(' ')[0] || '';
        if (stateAbbr.toUpperCase() !== filters.state.toUpperCase()) continue;
      }
      if (filters.propertyId && property.id !== filters.propertyId) continue;

      const publishedUnits = await this.getPublishedUnitsForProperty(property.id);
      for (const unit of publishedUnits) {
        if (unit.status !== "Vacant") continue;
        if (filters.minBedrooms !== undefined && unit.bedrooms < filters.minBedrooms) continue;
        if (filters.maxBedrooms !== undefined && unit.bedrooms > filters.maxBedrooms) continue;
        if (filters.maxRent && unit.currentRent && unit.currentRent > filters.maxRent) continue;
        if (filters.minRent && unit.currentRent && unit.currentRent < filters.minRent) continue;
        results.push({ ...unit, propertyName: property.name, propertyAddress: property.address });
      }
    }

    return results;
  }

  async getPortfolioSummary(tenantId: string): Promise<{
    cities: Array<{ city: string; state: string; propertyCount: number; vacantUnits: number }>;
    totalProperties: number;
    totalUnits: number;
    totalVacant: number;
    rentRange: { min: number; max: number };
    bedroomBreakdown: Record<string, number>;
  }> {
    const properties = await this.getPublishedProperties(tenantId);
    const cityMap = new Map<string, { city: string; state: string; propertyCount: number; vacantUnits: number }>();
    let totalUnits = 0;
    let totalVacant = 0;
    let minRent = Infinity;
    let maxRent = 0;
    const bedroomBreakdown: Record<string, number> = {};

    for (const property of properties) {
      const addressParts = property.address.split(',').map(p => p.trim());
      const cityPart = addressParts.length >= 2 ? addressParts[addressParts.length - 2] : 'Unknown';
      const stateZip = addressParts.length >= 1 ? addressParts[addressParts.length - 1] : '';
      const statePart = stateZip.split(' ')[0] || 'Unknown';
      const cityKey = `${cityPart}|${statePart}`;

      if (!cityMap.has(cityKey)) {
        cityMap.set(cityKey, { city: cityPart, state: statePart, propertyCount: 0, vacantUnits: 0 });
      }
      const cityEntry = cityMap.get(cityKey)!;
      cityEntry.propertyCount++;

      const units = await this.getPublishedUnitsForProperty(property.id);
      totalUnits += units.length;

      for (const unit of units) {
        if (unit.status === "Vacant") {
          totalVacant++;
          cityEntry.vacantUnits++;
        }
        if (unit.currentRent) {
          if (unit.currentRent < minRent) minRent = unit.currentRent;
          if (unit.currentRent > maxRent) maxRent = unit.currentRent;
        }
        const bedroomLabel = unit.bedrooms === 0 ? "Studio" : `${unit.bedrooms}BR`;
        bedroomBreakdown[bedroomLabel] = (bedroomBreakdown[bedroomLabel] || 0) + 1;
      }
    }

    return {
      cities: Array.from(cityMap.values()).sort((a, b) => a.city.localeCompare(b.city)),
      totalProperties: properties.length,
      totalUnits,
      totalVacant,
      rentRange: { min: minRent === Infinity ? 0 : minRent, max: maxRent },
      bedroomBreakdown,
    };
  }

  async createChatSession(session: InsertChatSession): Promise<ChatSession> {
    const [result] = await db.insert(chatSessions).values(session).returning();
    return result;
  }

  async getChatSession(id: string): Promise<ChatSession | undefined> {
    const [result] = await db.select().from(chatSessions).where(eq(chatSessions.id, id));
    return result;
  }

  async updateChatSession(id: string, updates: { messageHistory?: Array<{ role: string; content: string }>; conversationId?: string; prospectId?: string }): Promise<ChatSession | undefined> {
    const [result] = await db.update(chatSessions).set({ ...updates, updatedAt: new Date() }).where(eq(chatSessions.id, id)).returning();
    return result;
  }

  async getAIToolPermissions(tenantId: string): Promise<AIToolPermission[]> {
    return await db.select().from(aiToolPermissions).where(eq(aiToolPermissions.tenantId, tenantId));
  }

  async getAIToolPermission(tenantId: string, taskName: string): Promise<AIToolPermission | undefined> {
    const [result] = await db.select().from(aiToolPermissions).where(
      and(eq(aiToolPermissions.tenantId, tenantId), eq(aiToolPermissions.taskName, taskName))
    );
    return result;
  }

  async upsertAIToolPermission(tenantId: string, taskName: string, enabled: boolean): Promise<AIToolPermission> {
    const existing = await this.getAIToolPermission(tenantId, taskName);
    if (existing) {
      const [result] = await db.update(aiToolPermissions)
        .set({ enabled: enabled ? "true" : "false", updatedAt: new Date() })
        .where(eq(aiToolPermissions.id, existing.id))
        .returning();
      return result;
    }
    const [result] = await db.insert(aiToolPermissions).values({
      tenantId,
      taskName,
      enabled: enabled ? "true" : "false",
    }).returning();
    return result;
  }

  async createContactSubmission(submission: InsertContactSubmission): Promise<ContactSubmission> {
    const [result] = await db.insert(contactSubmissions).values(submission).returning();
    return result;
  }
}

export const storage = new DbStorage();
