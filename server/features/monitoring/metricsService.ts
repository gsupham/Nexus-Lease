import { db } from "../../db";
import { softLocks, leadConversations, availabilityCache, actionLogs } from "@shared/schema";
import { eq, gte, and, count, sql } from "drizzle-orm";

export interface SoftLockMetrics {
  activeLocks: number;
  expiredLocksLast24h: number;
  totalLocksLast24h: number;
  conversionRate: number;
}

export interface BookingMetrics {
  totalLeads: number;
  leadsByState: Record<string, number>;
  conversionFunnel: {
    inquiry: number;
    offering: number;
    softLocked: number;
    confirmedPendingPms: number;
    confirmed: number;
  };
  overallConversionRate: number;
}

export interface ActionMetrics {
  totalActionsLast24h: number;
  actionsByType: Record<string, number>;
  deniedActionsLast24h: number;
  topActors: { actorId: string; actorType: string; count: number }[];
}

export interface SystemMetrics {
  softLocks: SoftLockMetrics;
  bookings: BookingMetrics;
  actions: ActionMetrics;
  slots: {
    available: number;
    booked: number;
    pmsBlocked: number;
    softLocked: number;
  };
}

export async function getSoftLockMetrics(): Promise<SoftLockMetrics> {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [activeLocksResult] = await db
    .select({ count: count() })
    .from(softLocks)
    .where(gte(softLocks.expiresAt, now));

  const [totalLocksResult] = await db
    .select({ count: count() })
    .from(softLocks)
    .where(gte(softLocks.createdAt, yesterday));

  const [confirmedFromLocks] = await db
    .select({ count: count() })
    .from(leadConversations)
    .where(
      and(
        eq(leadConversations.state, "CONFIRMED"),
        gte(leadConversations.updatedAt, yesterday)
      )
    );

  const totalLocks = totalLocksResult?.count || 0;
  const confirmed = confirmedFromLocks?.count || 0;

  return {
    activeLocks: activeLocksResult?.count || 0,
    expiredLocksLast24h: Math.max(0, totalLocks - (activeLocksResult?.count || 0)),
    totalLocksLast24h: totalLocks,
    conversionRate: totalLocks > 0 ? Math.round((confirmed / totalLocks) * 100) : 0,
  };
}

export async function getBookingMetrics(): Promise<BookingMetrics> {
  const allLeads = await db.select().from(leadConversations);

  const leadsByState: Record<string, number> = {};
  for (const lead of allLeads) {
    leadsByState[lead.state] = (leadsByState[lead.state] || 0) + 1;
  }

  const funnel = {
    inquiry: leadsByState["INQUIRY"] || 0,
    offering: leadsByState["OFFERING"] || 0,
    softLocked: leadsByState["SOFT_LOCKED"] || 0,
    confirmedPendingPms: leadsByState["CONFIRMED_PENDING_PMS"] || 0,
    confirmed: leadsByState["CONFIRMED"] || 0,
  };

  const totalLeads = allLeads.length;
  const confirmed = funnel.confirmed;

  return {
    totalLeads,
    leadsByState,
    conversionFunnel: funnel,
    overallConversionRate: totalLeads > 0 ? Math.round((confirmed / totalLeads) * 100) : 0,
  };
}

export async function getActionMetrics(): Promise<ActionMetrics> {
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const recentActions = await db
    .select()
    .from(actionLogs)
    .where(gte(actionLogs.createdAt, yesterday));

  const actionsByType: Record<string, number> = {};
  let deniedCount = 0;
  const actorCounts: Record<string, { actorType: string; count: number }> = {};

  for (const action of recentActions) {
    actionsByType[action.action] = (actionsByType[action.action] || 0) + 1;
    
    if (action.permitted === "false") {
      deniedCount++;
    }

    const key = `${action.actorType}:${action.actorId}`;
    if (!actorCounts[key]) {
      actorCounts[key] = { actorType: action.actorType, count: 0 };
    }
    actorCounts[key].count++;
  }

  const topActors = Object.entries(actorCounts)
    .map(([key, val]) => ({
      actorId: key.split(":")[1],
      actorType: val.actorType,
      count: val.count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return {
    totalActionsLast24h: recentActions.length,
    actionsByType,
    deniedActionsLast24h: deniedCount,
    topActors,
  };
}

export async function getSlotMetrics(): Promise<SystemMetrics["slots"]> {
  const slots = await db.select().from(availabilityCache);

  const metrics = {
    available: 0,
    booked: 0,
    pmsBlocked: 0,
    softLocked: 0,
  };

  for (const slot of slots) {
    switch (slot.status) {
      case "AVAILABLE":
        metrics.available++;
        break;
      case "BOOKED":
        metrics.booked++;
        break;
      case "PMS_BLOCKED":
        metrics.pmsBlocked++;
        break;
      case "SOFT_LOCK":
        metrics.softLocked++;
        break;
    }
  }

  return metrics;
}

export async function getAllMetrics(): Promise<SystemMetrics> {
  const [softLockMetrics, bookingMetrics, actionMetrics, slotMetrics] = await Promise.all([
    getSoftLockMetrics(),
    getBookingMetrics(),
    getActionMetrics(),
    getSlotMetrics(),
  ]);

  return {
    softLocks: softLockMetrics,
    bookings: bookingMetrics,
    actions: actionMetrics,
    slots: slotMetrics,
  };
}
