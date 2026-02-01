import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, integer, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const unitStatusEnum = pgEnum("unit_status", ["Vacant", "Occupied", "Notice"]);
export const availabilityStatusEnum = pgEnum("availability_status", ["AVAILABLE", "SOFT_LOCK", "BOOKED", "PMS_BLOCKED"]);
export const conversationStateEnum = pgEnum("conversation_state", ["INQUIRY", "OFFERING", "SOFT_LOCKED", "CONFIRMED_PENDING_PMS", "CONFIRMED", "CANCELLED", "EXPIRED"]);
export const leadSourceEnum = pgEnum("lead_source", ["SMS", "PHONE", "APARTMENTS_COM", "FACEBOOK", "ZILLOW", "WALK_IN", "OTHER"]);
export const messageDirectionEnum = pgEnum("message_direction", ["INBOUND", "OUTBOUND"]);

export const properties = pgTable("properties", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  address: text("address").notNull(),
  timezone: text("timezone").notNull().default("America/New_York"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const units = pgTable("units", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  propertyId: varchar("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }),
  unitNumber: text("unit_number").notNull(),
  status: unitStatusEnum("status").notNull().default("Vacant"),
  currentRent: integer("current_rent"),
  bedrooms: integer("bedrooms").notNull().default(1),
  bathrooms: text("bathrooms").notNull().default("1"),
  sqft: integer("sqft"),
  floorPlan: text("floor_plan"),
  amenities: text("amenities").array(),
  assignedAgentId: varchar("assigned_agent_id").references(() => agents.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const agents = pgTable("agents", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  propertyIdLink: varchar("property_id_link").references(() => properties.id, { onDelete: "set null" }),
  calendarUri: text("calendar_uri"),
  workSchedule: text("work_schedule"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const availabilityCache = pgTable("availability_cache", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  unitId: varchar("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
  startTimeUtc: timestamp("start_time_utc").notNull(),
  endTimeUtc: timestamp("end_time_utc").notNull(),
  status: availabilityStatusEnum("status").notNull(),
  source: text("source").notNull(),
  expiresAtUtc: timestamp("expires_at_utc"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const activeNegotiations = pgTable("active_negotiations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  prospectId: text("prospect_id").notNull(),
  unitId: varchar("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
  startTimeUtc: timestamp("start_time_utc").notNull(),
  expiresAtUtc: timestamp("expires_at_utc").notNull(),
  status: availabilityStatusEnum("status").notNull().default("SOFT_LOCK"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const leadConversations = pgTable("lead_conversations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  prospectId: text("prospect_id").notNull().unique(),
  prospectName: text("prospect_name"),
  prospectPhone: text("prospect_phone"),
  prospectEmail: text("prospect_email"),
  source: leadSourceEnum("source").notNull().default("OTHER"),
  lastMessage: text("last_message"),
  currentState: conversationStateEnum("current_state").notNull().default("INQUIRY"),
  writeBackSuccess: integer("write_back_success").notNull().default(0),
  activeUnitId: varchar("active_unit_id").references(() => units.id, { onDelete: "set null" }),
  assignedAgentId: varchar("assigned_agent_id").references(() => agents.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const messages = pgTable("messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  conversationId: varchar("conversation_id").notNull().references(() => leadConversations.id, { onDelete: "cascade" }),
  direction: messageDirectionEnum("direction").notNull(),
  content: text("content").notNull(),
  senderType: text("sender_type").notNull().default("AI"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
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

export const insertAvailabilityCacheSchema = createInsertSchema(availabilityCache).omit({
  id: true,
  createdAt: true,
});

export const insertActiveNegotiationSchema = createInsertSchema(activeNegotiations).omit({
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

export type InsertProperty = z.infer<typeof insertPropertySchema>;
export type Property = typeof properties.$inferSelect;

export type InsertUnit = z.infer<typeof insertUnitSchema>;
export type Unit = typeof units.$inferSelect;

export type InsertAgent = z.infer<typeof insertAgentSchema>;
export type Agent = typeof agents.$inferSelect;

export type InsertAvailabilityCache = z.infer<typeof insertAvailabilityCacheSchema>;
export type AvailabilityCache = typeof availabilityCache.$inferSelect;

export type InsertActiveNegotiation = z.infer<typeof insertActiveNegotiationSchema>;
export type ActiveNegotiation = typeof activeNegotiations.$inferSelect;

export type InsertLeadConversation = z.infer<typeof insertLeadConversationSchema>;
export type LeadConversation = typeof leadConversations.$inferSelect;

export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type Message = typeof messages.$inferSelect;
