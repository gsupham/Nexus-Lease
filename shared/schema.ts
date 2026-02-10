import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, integer, pgEnum, jsonb, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// ============================================================================
// NEXUS-LEASE SCHEMA
// ============================================================================
// This is a PROPERTY-CENTRIC scheduling system. Tours are booked at the
// property level with a leasing agent — NOT tied to specific units. Prospects
// browse units to find what they like, then book a property tour through the
// AI chatbot. The agent shows them relevant units during the tour.
//
// Key design decisions:
// - availability_cache.unitId is NULLABLE: slots represent agent time at a
//   property, not unit-specific appointments
// - Soft locks are scoped to property + agent to prevent double-booking an
//   agent's time across concurrent negotiations
// - Lead conversations track optional "activeUnitId" as a preference hint
//   (which unit sparked interest), not a booking target
// - Business hours (DEFAULT_BUSINESS_HOURS) serve as a fallback when no
//   agents with work schedules are assigned to a property
// ============================================================================

// Use timestamptz for all datetime fields to prevent timezone drift
const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

export const unitStatusEnum = pgEnum("unit_status", ["Vacant", "Occupied", "Notice"]);
export const availabilityStatusEnum = pgEnum("availability_status", ["AVAILABLE", "SOFT_LOCK", "BOOKED", "PMS_BLOCKED"]);
export const conversationStateEnum = pgEnum("conversation_state", ["INQUIRY", "QUALIFYING", "OFFERING", "SOFT_LOCKED", "CONFIRMING", "SYNCED", "CANCELLED", "EXPIRED"]);
export const leadSourceEnum = pgEnum("lead_source", ["SMS", "PHONE", "APARTMENTS_COM", "FACEBOOK", "ZILLOW", "WALK_IN", "WEBSITE_CHAT", "OTHER"]);
export const messageDirectionEnum = pgEnum("message_direction", ["INBOUND", "OUTBOUND"]);
export const pmsSyncStatusEnum = pgEnum("pms_sync_status", ["NOT_APPLICABLE", "PENDING", "SYNCED", "FAILED"]);
export const agentRoleEnum = pgEnum("agent_role", ["ADMIN", "MANAGER", "AGENT"]);
export const actorTypeEnum = pgEnum("actor_type", ["AI", "HUMAN"]);
export const dispositionEnum = pgEnum("disposition", ["NO_AVAILABILITY", "DECLINED", "NO_RESPONSE", "BOOKED", "ESCALATED"]);
export const userRoleEnum = pgEnum("user_role", ["OWNER", "ADMIN", "MANAGER", "AGENT"]);

export interface BusinessHoursDay {
  start: string;
  end: string;
  enabled: boolean;
}

export interface TenantSettings {
  fromEmail?: string;
  replyToEmail?: string;
  websiteUrl?: string;
  timezone?: string;
  softLockDurationMinutes?: number;
  tourReminderHours?: number;
  tourLeadTimeHours?: number;
  leasingOfficePhone?: string;
  leasingOfficeEmail?: string;
  aiGreetingMessage?: string;
  aiSystemPrompt?: string;
  aiToolDescriptions?: Record<string, string>;
  aiToolDisabledMessages?: Record<string, string>;
  businessHours?: Record<string, BusinessHoursDay>;
}

// Fallback schedule used when a property has NO agents with work schedules.
// The availability engine checks agent schedules first; if none exist, it
// generates tour slots from these hours instead.
export const DEFAULT_BUSINESS_HOURS: Record<string, BusinessHoursDay> = {
  monday: { start: "09:00", end: "17:00", enabled: true },
  tuesday: { start: "09:00", end: "17:00", enabled: true },
  wednesday: { start: "09:00", end: "17:00", enabled: true },
  thursday: { start: "09:00", end: "17:00", enabled: true },
  friday: { start: "09:00", end: "17:00", enabled: true },
  saturday: { start: "10:00", end: "14:00", enabled: true },
  sunday: { start: "00:00", end: "00:00", enabled: false },
};

export const DEFAULT_TENANT_SETTINGS: TenantSettings = {
  fromEmail: "",
  replyToEmail: "",
  websiteUrl: "",
  timezone: "America/New_York",
  softLockDurationMinutes: 10,
  tourReminderHours: 24,
  tourLeadTimeHours: 2,
  leasingOfficePhone: "",
  leasingOfficeEmail: "",
  aiGreetingMessage: "",
  aiSystemPrompt: "",
  aiToolDescriptions: {},
  aiToolDisabledMessages: {},
  businessHours: DEFAULT_BUSINESS_HOURS,
};

export const tenants = pgTable("tenants", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  publicTemplate: text("public_template").notNull().default("modern"),
  settings: jsonb("settings").$type<TenantSettings>(),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: userRoleEnum("role").notNull().default("AGENT"),
  isActive: text("is_active").notNull().default("true"),
  lastLoginAt: timestamptz("last_login_at"),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  sid: varchar("sid").primaryKey(),
  sess: jsonb("sess").notNull(),
  expire: timestamp("expire", { withTimezone: true }).notNull(),
});

export const properties = pgTable("properties", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  address: text("address").notNull(),
  timezone: text("timezone").notNull().default("America/New_York"),
  headline: text("headline"),
  publicDescription: text("public_description"),
  photos: text("photos").array(),
  isPublished: text("is_published").notNull().default("false"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const units = pgTable("units", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  propertyId: varchar("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }),
  unitNumber: text("unit_number").notNull(),
  status: unitStatusEnum("status").notNull().default("Vacant"),
  currentRent: integer("current_rent"),
  bedrooms: integer("bedrooms").notNull().default(1),
  bathrooms: text("bathrooms").notNull().default("1"),
  sqft: integer("sqft"),
  floorPlan: text("floor_plan"),
  amenities: text("amenities").array(),
  headline: text("headline"),
  publicDescription: text("public_description"),
  photos: text("photos").array(),
  virtualTourUrl: text("virtual_tour_url"),
  isPublished: text("is_published").notNull().default("false"),
  assignedAgentId: varchar("assigned_agent_id").references(() => agents.id, { onDelete: "set null" }),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const agents = pgTable("agents", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  role: agentRoleEnum("role").notNull().default("AGENT"),
  propertyIdLink: varchar("property_id_link").references(() => properties.id, { onDelete: "set null" }),
  calendarUri: text("calendar_uri"),
  workSchedule: jsonb("work_schedule").$type<Record<string, { start: string; end: string; enabled: boolean }>>(),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const agentPropertyAssignments = pgTable("agent_property_assignments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  agentId: varchar("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),
  propertyId: varchar("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("apa_agent_property_unique").on(table.agentId, table.propertyId),
  index("apa_tenant_property_idx").on(table.tenantId, table.propertyId),
  index("apa_tenant_agent_idx").on(table.tenantId, table.agentId),
]);

// The core scheduling table. Each row represents a time slot at a property.
// PROPERTY-CENTRIC: propertyId + agentId define who/where; unitId is nullable
// because tours are property-level. unitId is only populated when a prospect
// expressed interest in a specific unit (optional preference, not a constraint).
// Status flow: AVAILABLE → SOFT_LOCK → BOOKED (or PMS_BLOCKED for manual blocks)
export const availabilityCache = pgTable("availability_cache", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  propertyId: varchar("property_id").references(() => properties.id, { onDelete: "cascade" }),
  agentId: varchar("agent_id").references(() => agents.id, { onDelete: "set null" }),
  unitId: varchar("unit_id").references(() => units.id, { onDelete: "cascade" }), // Nullable by design — tours are property-level, not unit-specific
  startTimeUtc: timestamptz("start_time_utc").notNull(),
  endTimeUtc: timestamptz("end_time_utc").notNull(),
  status: availabilityStatusEnum("status").notNull(),
  source: text("source").notNull(),
  version: integer("version").notNull().default(1),
  lockExpiresAt: timestamptz("lock_expires_at"),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

// Temporary holds on time slots during active negotiations. Prevents double-booking
// by reserving an agent's time while the chatbot collects prospect details.
// TTL is configurable per tenant (default 10 minutes). Expired locks are cleaned
// up by availabilityEngine.expireSoftLocks() on each calendar/availability request.
export const softLocks = pgTable("soft_locks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  slotId: varchar("slot_id").notNull().references(() => availabilityCache.id, { onDelete: "cascade" }),
  prospectId: text("prospect_id").notNull(),
  expiresAt: timestamptz("expires_at").notNull().default(sql`now() + interval '10 minutes'`),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

// Tracks each prospect's journey through the booking funnel.
// State machine: INQUIRY → QUALIFYING → OFFERING → SOFT_LOCKED → CONFIRMING → SYNCED
// Also: CANCELLED, EXPIRED for terminal states.
// activePropertyId = which property the tour is at (primary booking target)
// activeUnitId = optional preference hint from the prospect (e.g., "I liked Unit 3B")
// preferredBedrooms/preferredBudget = intake data collected by the chatbot
export const leadConversations = pgTable("lead_conversations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  prospectId: text("prospect_id").notNull().unique(),
  prospectName: text("prospect_name"),
  prospectPhone: text("prospect_phone"),
  prospectEmail: text("prospect_email"),
  source: leadSourceEnum("source").notNull().default("OTHER"),
  lastMessage: text("last_message"),
  currentState: conversationStateEnum("current_state").notNull().default("INQUIRY"),
  disposition: dispositionEnum("disposition"),
  lastSlotOfferedId: varchar("last_slot_offered_id").references(() => availabilityCache.id, { onDelete: "set null" }),
  pmsSyncStatus: pmsSyncStatusEnum("pms_sync_status").notNull().default("NOT_APPLICABLE"),
  activeUnitId: varchar("active_unit_id").references(() => units.id, { onDelete: "set null" }), // Optional preference, not a booking target
  activePropertyId: varchar("active_property_id").references(() => properties.id, { onDelete: "set null" }),
  assignedAgentId: varchar("assigned_agent_id").references(() => agents.id, { onDelete: "set null" }),
  preferredBedrooms: integer("preferred_bedrooms"),
  preferredBudget: integer("preferred_budget"),
  tourStartTime: timestamptz("tour_start_time"),
  tourEndTime: timestamptz("tour_end_time"),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

export const messages = pgTable("messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  conversationId: varchar("conversation_id").notNull().references(() => leadConversations.id, { onDelete: "cascade" }),
  direction: messageDirectionEnum("direction").notNull(),
  content: text("content").notNull(),
  senderType: text("sender_type").notNull().default("AI"),
  mediaUrls: text("media_urls").array(),
  twilioMessageSid: text("twilio_message_sid"),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const insertPropertySchema = createInsertSchema(properties).omit({
  id: true,
  createdAt: true,
});

export const insertUnitSchema = createInsertSchema(units).omit({
  id: true,
  createdAt: true,
});

export const insertAgentSchema = createInsertSchema(agents).omit({
  id: true,
  createdAt: true,
});

export const insertAgentPropertyAssignmentSchema = createInsertSchema(agentPropertyAssignments).omit({
  id: true,
  createdAt: true,
});

export const insertAvailabilityCacheSchema = createInsertSchema(availabilityCache).omit({
  id: true,
  createdAt: true,
});

export const insertSoftLockSchema = createInsertSchema(softLocks).omit({
  id: true,
  createdAt: true,
});

export const insertLeadConversationSchema = createInsertSchema(leadConversations).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertMessageSchema = createInsertSchema(messages).omit({
  id: true,
  createdAt: true,
});

export const actionLogs = pgTable("action_logs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  actorType: actorTypeEnum("actor_type").notNull(),
  actorId: varchar("actor_id"),
  conversationId: varchar("conversation_id").references(() => leadConversations.id, { onDelete: "set null" }),
  targetType: text("target_type"),
  targetId: varchar("target_id"),
  previousState: text("previous_state"),
  newState: text("new_state"),
  permitted: text("permitted").notNull().default("true"),
  reason: text("reason"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const chatSessions = pgTable("chat_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  conversationId: varchar("conversation_id").references(() => leadConversations.id, { onDelete: "set null" }),
  prospectId: text("prospect_id"),
  messageHistory: jsonb("message_history").$type<Array<{ role: string; content: string }>>().notNull().default([]),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

export const insertChatSessionSchema = createInsertSchema(chatSessions).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const aiToolPermissions = pgTable("ai_tool_permissions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  taskName: text("task_name").notNull(),
  enabled: text("enabled").notNull().default("true"),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

export const insertAIToolPermissionSchema = createInsertSchema(aiToolPermissions).omit({
  id: true,
  updatedAt: true,
});

export const insertActionLogSchema = createInsertSchema(actionLogs).omit({
  id: true,
  createdAt: true,
});

export const insertTenantSchema = createInsertSchema(tenants).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  lastLoginAt: true,
});

export type InsertActionLog = z.infer<typeof insertActionLogSchema>;
export type ActionLog = typeof actionLogs.$inferSelect;

export type InsertTenant = z.infer<typeof insertTenantSchema>;
export type Tenant = typeof tenants.$inferSelect;

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export type InsertProperty = z.infer<typeof insertPropertySchema>;
export type Property = typeof properties.$inferSelect;

export type InsertUnit = z.infer<typeof insertUnitSchema>;
export type Unit = typeof units.$inferSelect;

export type InsertAgent = z.infer<typeof insertAgentSchema>;
export type Agent = typeof agents.$inferSelect;

export type InsertAgentPropertyAssignment = z.infer<typeof insertAgentPropertyAssignmentSchema>;
export type AgentPropertyAssignment = typeof agentPropertyAssignments.$inferSelect;

export type InsertAvailabilityCache = z.infer<typeof insertAvailabilityCacheSchema>;
export type AvailabilityCache = typeof availabilityCache.$inferSelect;

export type InsertSoftLock = z.infer<typeof insertSoftLockSchema>;
export type SoftLock = typeof softLocks.$inferSelect;

export type InsertLeadConversation = z.infer<typeof insertLeadConversationSchema>;
export type LeadConversation = typeof leadConversations.$inferSelect;

export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type Message = typeof messages.$inferSelect;

export type InsertChatSession = z.infer<typeof insertChatSessionSchema>;
export type ChatSession = typeof chatSessions.$inferSelect;

export type InsertAIToolPermission = z.infer<typeof insertAIToolPermissionSchema>;
export type AIToolPermission = typeof aiToolPermissions.$inferSelect;

export const contactSubmissions = pgTable("contact_submissions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: varchar("name").notNull(),
  email: varchar("email").notNull(),
  company: varchar("company"),
  message: text("message").notNull(),
  createdAt: timestamptz("created_at").defaultNow().notNull(),
});

export const insertContactSubmissionSchema = createInsertSchema(contactSubmissions).omit({ id: true, createdAt: true });
export type InsertContactSubmission = z.infer<typeof insertContactSubmissionSchema>;
export type ContactSubmission = typeof contactSubmissions.$inferSelect;
