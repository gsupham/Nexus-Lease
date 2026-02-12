// ============================================================================
// AVAILABILITY ENGINE
// ============================================================================
// Generates tour availability at the PROPERTY level (not per-unit). The engine:
// 1. Looks up agents assigned to the property and uses their work schedules
// 2. If NO agents have schedules, falls back to tenant business hours
// 3. Checks existing bookings to avoid double-booking any agent
// 4. Returns de-duplicated time slots sorted chronologically
//
// TIMEZONE HANDLING: Agent schedule hours (e.g. 9:00-17:00) are interpreted
// in the property's timezone (e.g. America/Denver). The engine converts them
// to UTC for storage and comparison. This ensures a 9-5 schedule in Denver
// shows as 9 AM-5 PM Mountain Time to the user, not 9 AM-5 PM UTC.
//
// All slots have unitId = null because tours are property-level. The agent
// assigned to the tour will show the prospect whichever units match their
// preferences during the visit.
// ============================================================================

import { storage } from "../storage";
import type { InsertAvailabilityCache } from "@shared/schema";
import { DEFAULT_BUSINESS_HOURS } from "@shared/schema";

const TOUR_SLOT_DURATION_MINUTES = 60;
const DAYS_AHEAD = 14;
const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

interface WorkDaySchedule {
  start: string;
  end: string;
  enabled: boolean;
}

export interface GeneratedTourSlot {
  startTime: Date;
  endTime: Date;
  agentId?: string;
  agentName?: string;
}

export interface AvailabilityCheckResult {
  available: boolean;
  conflicts: string[];
  reason?: string;
}

export interface DirectBookingResult {
  success: boolean;
  bookingId?: string;
  agentId?: string;
  agentName?: string;
  reason?: string;
}

// Round-trip conversion: create a UTC ref date, format it in the target timezone to
// find the UTC↔local offset, then subtract that offset. This automatically handles
// DST transitions because toLocaleString() reflects the timezone rules for that date.
function localTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timezone: string): Date {
  const utcRef = new Date(Date.UTC(year, month, day, hour, minute, 0, 0));
  const tzStr = utcRef.toLocaleString('en-US', { timeZone: timezone });
  const tzDate = new Date(tzStr);
  const offset = tzDate.getTime() - utcRef.getTime();
  return new Date(utcRef.getTime() - offset);
}

// Extracts the local calendar day in the property's timezone. A UTC date near midnight
// may be a different day locally (e.g. 2026-02-11T01:00Z is still Feb 10 in Denver).
function getDayInTimezone(utcDate: Date, timezone: string): { year: number; month: number; day: number; dayOfWeek: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  }).formatToParts(utcDate);
  const year = parseInt(parts.find(p => p.type === 'year')!.value);
  const month = parseInt(parts.find(p => p.type === 'month')!.value) - 1;
  const day = parseInt(parts.find(p => p.type === 'day')!.value);
  const weekdayStr = parts.find(p => p.type === 'weekday')!.value.toLowerCase();
  const weekdays: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
  return { year, month, day, dayOfWeek: weekdays[weekdayStr] ?? 0 };
}

export class AvailabilityEngine {
  private async getPropertyTimezone(tenantId: string, propertyId: string): Promise<string> {
    const property = await storage.getProperty(tenantId, propertyId);
    if (property?.timezone) return property.timezone;
    const settings = await storage.getTenantSettings(tenantId);
    return settings.timezone || 'America/Chicago';
  }

  async checkPropertyAvailability(tenantId: string, propertyId: string, startTimeUtc: Date, endTimeUtc: Date): Promise<AvailabilityCheckResult> {
    const conflicts: string[] = [];
    const existingEntries = await storage.getBookedSlotsForProperty(tenantId, propertyId, startTimeUtc, endTimeUtc);

    for (const entry of existingEntries) {
      if (entry.status === "PMS_BLOCKED" && !entry.agentId) {
        conflicts.push(`Property blocked at ${entry.startTimeUtc.toISOString()}`);
      }
    }

    if (conflicts.length > 0) {
      return { available: false, conflicts, reason: "Time slot is blocked by PMS" };
    }

    const agents = await storage.getAgents(tenantId, propertyId);

    if (agents.length === 0) {
      const hasAnyBooking = existingEntries.some(e => e.status === "BOOKED");
      if (hasAnyBooking) {
        return { available: false, conflicts: ["No agents assigned and slot already booked"], reason: "Time slot already booked" };
      }
      return { available: true, conflicts: [] };
    }

    const now = new Date();
    const busyAgentIds = new Set<string>();
    for (const entry of existingEntries) {
      if (entry.status === "BOOKED" && entry.agentId) {
        busyAgentIds.add(entry.agentId);
      }
      if (entry.status === "PMS_BLOCKED" && entry.agentId) {
        busyAgentIds.add(entry.agentId);
      }
    }

    const freeAgents = agents.filter(a => !busyAgentIds.has(a.id));
    if (freeAgents.length === 0) {
      return {
        available: false,
        conflicts: [`All ${agents.length} agent(s) booked at this time`],
        reason: "All agents are booked at this time",
      };
    }

    return { available: true, conflicts: [] };
  }

  async getAvailabilitySummary(tenantId: string, propertyId: string): Promise<{ availableDays: Array<{ date: string; dayOfWeek: string; slotCount: number }>; totalSlots: number; nextAvailableDate: string | null }> {
    const allSlots = await this.generateTourSlots(tenantId, propertyId);
    const dayMap = new Map<string, { dayOfWeek: string; count: number }>();
    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

    for (const slot of allSlots) {
      const dateStr = slot.startTime.toISOString().split("T")[0];
      if (!dayMap.has(dateStr)) {
        dayMap.set(dateStr, { dayOfWeek: dayNames[slot.startTime.getDay()], count: 0 });
      }
      dayMap.get(dateStr)!.count++;
    }

    const availableDays = Array.from(dayMap.entries())
      .map(([date, info]) => ({ date, dayOfWeek: info.dayOfWeek, slotCount: info.count }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      availableDays,
      totalSlots: allSlots.length,
      nextAvailableDate: availableDays.length > 0 ? availableDays[0].date : null,
    };
  }

  async getSlotsForDate(tenantId: string, propertyId: string, targetDate: string): Promise<GeneratedTourSlot[]> {
    const allSlots = await this.generateTourSlots(tenantId, propertyId);
    
    const normalizedTarget = this.normalizeDate(targetDate, allSlots);
    console.log(`[AVAILABILITY] getSlotsForDate: raw input="${targetDate}" → normalized="${normalizedTarget}"`);
    
    const filtered = allSlots.filter(slot => slot.startTime.toISOString().split("T")[0] === normalizedTarget);
    
    if (filtered.length === 0 && allSlots.length > 0) {
      const availDates = Array.from(new Set(allSlots.map(s => s.startTime.toISOString().split("T")[0])));
      console.warn(`[AVAILABILITY] getSlotsForDate: 0 slots matched "${normalizedTarget}". Available dates: ${availDates.join(', ')}`);
    }
    
    return filtered;
  }

  private normalizeDate(input: string, allSlots: GeneratedTourSlot[]): string {
    const availDates = allSlots.map(s => s.startTime.toISOString().split("T")[0]);
    
    if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
      if (availDates.includes(input)) return input;
      
      const inputMonthDay = input.substring(5);
      const yearCorrected = availDates.find(d => d.substring(5) === inputMonthDay);
      if (yearCorrected) {
        console.warn(`[AVAILABILITY] AI passed wrong year: "${input}" → corrected to "${yearCorrected}"`);
        return yearCorrected;
      }
      return input;
    }
    
    const parsed = new Date(input);
    if (!isNaN(parsed.getTime())) {
      const iso = parsed.toISOString().split("T")[0];
      if (availDates.includes(iso)) {
        console.log(`[AVAILABILITY] Normalized non-standard date "${input}" → "${iso}"`);
        return iso;
      }
      const isoMonthDay = iso.substring(5);
      const yearCorrected = availDates.find(d => d.substring(5) === isoMonthDay);
      if (yearCorrected) {
        console.warn(`[AVAILABILITY] AI passed wrong year via parsed date: "${input}" → "${yearCorrected}"`);
        return yearCorrected;
      }
      return iso;
    }
    
    const dayNamesList = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const lowerInput = input.toLowerCase().trim();
    const dayIndex = dayNamesList.indexOf(lowerInput);
    if (dayIndex !== -1) {
      const match = allSlots.find(s => s.startTime.getDay() === dayIndex);
      if (match) {
        const iso = match.startTime.toISOString().split("T")[0];
        console.log(`[AVAILABILITY] Resolved day name "${input}" → "${iso}"`);
        return iso;
      }
    }
    
    console.warn(`[AVAILABILITY] Could not normalize date "${input}", using as-is`);
    return input;
  }

  async generateTourSlots(tenantId: string, propertyId: string): Promise<GeneratedTourSlot[]> {
    const agents = await storage.getAgents(tenantId, propertyId);
    const settings = await storage.getTenantSettings(tenantId);
    const leadTimeHours = settings.tourLeadTimeHours || 2;
    const timezone = await this.getPropertyTimezone(tenantId, propertyId);

    console.log(`[AVAILABILITY] Property ${propertyId}: found ${agents.length} agents, timezone=${timezone}`);

    const schedules: Array<{ agentId?: string; agentName?: string; schedule: Record<string, WorkDaySchedule> }> = [];

    if (agents.length > 0) {
      for (const agent of agents) {
        const ws = agent.workSchedule as Record<string, WorkDaySchedule> | null;
        if (ws) {
          schedules.push({ agentId: agent.id, agentName: `${agent.firstName} ${agent.lastName}`, schedule: ws });
        }
      }
    }

    if (schedules.length === 0) {
      const bh = settings.businessHours || DEFAULT_BUSINESS_HOURS;
      schedules.push({ schedule: bh as Record<string, WorkDaySchedule> });
      console.log(`[AVAILABILITY] No agent schedules found, using business hours fallback`);
    } else {
      console.log(`[AVAILABILITY] Using ${schedules.length} agent schedule(s)`);
    }

    const now = new Date();
    const minLeadMs = leadTimeHours * 60 * 60 * 1000;
    const endDate = new Date(now.getTime() + DAYS_AHEAD * 24 * 60 * 60 * 1000);

    const blockedSlots = await storage.getBookedSlotsForProperty(tenantId, propertyId, now, endDate);
    console.log(`[AVAILABILITY] Found ${blockedSlots.length} blocked slots (booked/locked/pms-blocked)`);

    // Returns true if the agent has any overlapping booking/block in the time range.
    const isAgentBlocked = (agentId: string | undefined, start: Date, end: Date): boolean => {
      return blockedSlots.some(slot => {
        if (slot.status === "SOFT_LOCK" && slot.lockExpiresAt && slot.lockExpiresAt <= now) return false;
        if (agentId && slot.agentId && slot.agentId !== agentId) return false;
        const slotStart = new Date(slot.startTimeUtc).getTime();
        const slotEnd = new Date(slot.endTimeUtc).getTime();
        return start.getTime() < slotEnd && end.getTime() > slotStart;
      });
    };

    const allSlots: GeneratedTourSlot[] = [];
    const seenKeys = new Set<string>();

    // Iterate each agent's schedule × each of the next 14 days: convert schedule hours
    // from property-local time to UTC, then emit slots that pass lead-time and conflict checks.
    for (const { agentId, agentName, schedule } of schedules) {
      for (let dayOffset = 0; dayOffset < DAYS_AHEAD; dayOffset++) {
        const dayUtc = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000);
        const localDay = getDayInTimezone(dayUtc, timezone);
        const dayName = DAY_NAMES[localDay.dayOfWeek];
        const daySchedule = schedule[dayName];

        if (!daySchedule || !daySchedule.enabled) continue;

        const [startHour, startMin] = daySchedule.start.split(':').map(Number);
        const [endHour, endMin] = daySchedule.end.split(':').map(Number);

        let slotStartUtc = localTimeToUtc(localDay.year, localDay.month, localDay.day, startHour, startMin, timezone);
        const dayEndUtc = localTimeToUtc(localDay.year, localDay.month, localDay.day, endHour, endMin, timezone);

        while (slotStartUtc.getTime() + TOUR_SLOT_DURATION_MINUTES * 60 * 1000 <= dayEndUtc.getTime()) {
          const slotEndUtc = new Date(slotStartUtc.getTime() + TOUR_SLOT_DURATION_MINUTES * 60 * 1000);

          if (slotStartUtc.getTime() > now.getTime() + minLeadMs) {
            const key = `${slotStartUtc.getTime()}-${slotEndUtc.getTime()}-${agentId || 'default'}`;
            if (!seenKeys.has(key) && !isAgentBlocked(agentId, slotStartUtc, slotEndUtc)) {
              seenKeys.add(key);
              allSlots.push({
                startTime: new Date(slotStartUtc),
                endTime: new Date(slotEndUtc),
                agentId,
                agentName,
              });
            }
          }

          slotStartUtc = new Date(slotStartUtc.getTime() + TOUR_SLOT_DURATION_MINUTES * 60 * 1000);
        }
      }
    }

    allSlots.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

    const uniqueTimeSlots: GeneratedTourSlot[] = [];
    const timeKeys = new Set<string>();
    for (const slot of allSlots) {
      const timeKey = `${slot.startTime.getTime()}-${slot.endTime.getTime()}`;
      if (!timeKeys.has(timeKey)) {
        timeKeys.add(timeKey);
        uniqueTimeSlots.push(slot);
      }
    }

    const firstSlot = uniqueTimeSlots[0]?.startTime.toISOString() || "none";
    const lastSlot = uniqueTimeSlots[uniqueTimeSlots.length - 1]?.startTime.toISOString() || "none";
    console.log(`[AVAILABILITY] Result: ${allSlots.length} raw → ${uniqueTimeSlots.length} unique slots (${firstSlot} to ${lastSlot})`);

    return uniqueTimeSlots;
  }

  // Finds the first agent whose work schedule covers the requested time window
  // and has no conflicting bookings. Returns null if no agent is available.
  async findAvailableAgent(tenantId: string, propertyId: string, startTimeUtc: Date, endTimeUtc: Date): Promise<{ agentId: string; agentName: string } | null> {
    const agents = await storage.getAgents(tenantId, propertyId);
    if (agents.length === 0) return null;

    const timezone = await this.getPropertyTimezone(tenantId, propertyId);
    const now = new Date();
    const blockedSlots = await storage.getBookedSlotsForProperty(tenantId, propertyId, startTimeUtc, endTimeUtc);

    for (const agent of agents) {
      const ws = agent.workSchedule as Record<string, WorkDaySchedule> | null;
      if (!ws) continue;

      const localDay = getDayInTimezone(startTimeUtc, timezone);
      const dayName = DAY_NAMES[localDay.dayOfWeek];
      const daySchedule = ws[dayName];
      if (!daySchedule || !daySchedule.enabled) continue;

      const [startH, startM] = daySchedule.start.split(':').map(Number);
      const [endH, endM] = daySchedule.end.split(':').map(Number);
      const schedStartUtc = localTimeToUtc(localDay.year, localDay.month, localDay.day, startH, startM, timezone);
      const schedEndUtc = localTimeToUtc(localDay.year, localDay.month, localDay.day, endH, endM, timezone);

      if (startTimeUtc.getTime() < schedStartUtc.getTime() || endTimeUtc.getTime() > schedEndUtc.getTime()) continue;

      const hasConflict = blockedSlots.some(slot => {
        if (slot.agentId !== agent.id) return false;
        if (slot.status === "SOFT_LOCK" && slot.lockExpiresAt && slot.lockExpiresAt <= now) return false;
        const slotStart = new Date(slot.startTimeUtc).getTime();
        const slotEnd = new Date(slot.endTimeUtc).getTime();
        return startTimeUtc.getTime() < slotEnd && endTimeUtc.getTime() > slotStart;
      });

      if (!hasConflict) {
        return { agentId: agent.id, agentName: `${agent.firstName} ${agent.lastName}` };
      }
    }

    return null;
  }

  // Checks availability → finds an agent → creates a BOOKED entry in one step.
  // No soft lock — this is an immediate confirmation. Agent is auto-assigned (first available).
  async createDirectBooking(
    tenantId: string,
    prospectId: string,
    propertyId: string,
    startTimeUtc: Date,
    endTimeUtc: Date
  ): Promise<DirectBookingResult> {
    const availability = await this.checkPropertyAvailability(tenantId, propertyId, startTimeUtc, endTimeUtc);
    if (!availability.available) {
      return { success: false, reason: availability.reason || "Time slot is not available" };
    }

    const agent = await this.findAvailableAgent(tenantId, propertyId, startTimeUtc, endTimeUtc);

    const cacheEntry: InsertAvailabilityCache = {
      tenantId,
      propertyId,
      agentId: agent?.agentId || null,
      unitId: null,
      startTimeUtc,
      endTimeUtc,
      status: "BOOKED",
      source: `BOOKING:${prospectId}`,
      lockExpiresAt: null,
    };
    const createdEntry = await storage.createAvailabilityEntry(cacheEntry);

    console.log(`[BOOKING] Direct booking created for ${prospectId} at property ${propertyId} with agent ${agent?.agentName || 'unassigned'} (${startTimeUtc.toISOString()} - ${endTimeUtc.toISOString()})`);

    return {
      success: true,
      bookingId: createdEntry.id,
      agentId: agent?.agentId,
      agentName: agent?.agentName,
    };
  }

  // Stub retained for backward compatibility — called by cancelTour in
  // chatToolsService and conversationHandler. No-ops since soft locks are no
  // longer created; it just deletes the availability entry if one exists.
  async breakSoftLock(lockId: string): Promise<boolean> {
    try {
      const deleted = await storage.deleteAvailabilityEntry(lockId);
      return !!deleted;
    } catch (error) {
      console.error(`Failed to break soft lock ${lockId}:`, error);
      return false;
    }
  }

  async createManualBlock(tenantId: string, propertyId: string, startTimeUtc: Date, endTimeUtc: Date, reason: string): Promise<void> {
    const blockEntry: InsertAvailabilityCache = {
      tenantId,
      propertyId,
      agentId: null,
      unitId: null,
      startTimeUtc,
      endTimeUtc,
      status: "PMS_BLOCKED",
      source: `MANUAL:${reason}`,
      lockExpiresAt: null,
    };

    await storage.createAvailabilityEntry(blockEntry);
    console.log(`Manual block created for property ${propertyId} from ${startTimeUtc.toISOString()} to ${endTimeUtc.toISOString()}`);
  }
}

export const availabilityEngine = new AvailabilityEngine();
