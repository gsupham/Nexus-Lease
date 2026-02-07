import { storage } from "../storage";
import type { InsertAvailabilityCache, InsertSoftLock } from "@shared/schema";

const DEFAULT_SOFT_LOCK_TTL_MINUTES = 10;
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
}

export interface AvailabilityCheckResult {
  available: boolean;
  conflicts: string[];
  reason?: string;
}

export interface SoftLockResult {
  success: boolean;
  lockId?: string;
  expiresAt?: Date;
  reason?: string;
}

export class AvailabilityEngine {
  async checkAvailability(tenantId: string, unitId: string, startTimeUtc: Date, endTimeUtc: Date): Promise<AvailabilityCheckResult> {
    const conflicts: string[] = [];

    const existingEntries = await storage.getAvailabilityForUnit(tenantId, unitId, startTimeUtc, endTimeUtc);

    for (const entry of existingEntries) {
      if (entry.status === "BOOKED") {
        conflicts.push(`PMS booking exists at ${entry.startTimeUtc.toISOString()}`);
      }
      if (entry.status === "PMS_BLOCKED") {
        conflicts.push(`PMS blocked at ${entry.startTimeUtc.toISOString()}`);
      }
      if (entry.status === "SOFT_LOCK" && entry.lockExpiresAt && entry.lockExpiresAt > new Date()) {
        conflicts.push(`Soft lock active until ${entry.lockExpiresAt.toISOString()}`);
      }
    }

    if (conflicts.length > 0) {
      return {
        available: false,
        conflicts,
        reason: "Time slot conflicts with existing bookings or locks",
      };
    }

    return {
      available: true,
      conflicts: [],
    };
  }

  async generateTourSlots(tenantId: string, unitId: string): Promise<GeneratedTourSlot[]> {
    const unit = await storage.getUnit(tenantId, unitId);
    if (!unit) return [];

    const agents = await storage.getAgents(tenantId, unit.propertyId);
    if (agents.length === 0) return [];

    const now = new Date();
    const minLeadMs = 2 * 60 * 60 * 1000;
    const endDate = new Date(now.getTime() + DAYS_AHEAD * 24 * 60 * 60 * 1000);

    const blockedSlots = await storage.getAvailabilityForUnit(tenantId, unitId, now, endDate);
    const isBlocked = (start: Date, end: Date): boolean => {
      return blockedSlots.some(slot => {
        if (slot.status !== "BOOKED" && slot.status !== "SOFT_LOCK" && slot.status !== "PMS_BLOCKED") return false;
        if (slot.status === "SOFT_LOCK" && slot.lockExpiresAt && slot.lockExpiresAt <= now) return false;
        const slotStart = new Date(slot.startTimeUtc).getTime();
        const slotEnd = new Date(slot.endTimeUtc).getTime();
        return start.getTime() < slotEnd && end.getTime() > slotStart;
      });
    };

    const allSlots: GeneratedTourSlot[] = [];
    const seenKeys = new Set<string>();

    for (const agent of agents) {
      const schedule = agent.workSchedule as Record<string, WorkDaySchedule> | null;
      if (!schedule) continue;

      for (let dayOffset = 0; dayOffset < DAYS_AHEAD; dayOffset++) {
        const date = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000);
        const dayName = DAY_NAMES[date.getDay()];
        const daySchedule = schedule[dayName];

        if (!daySchedule || !daySchedule.enabled) continue;

        const [startHour, startMin] = daySchedule.start.split(':').map(Number);
        const [endHour, endMin] = daySchedule.end.split(':').map(Number);

        let slotStart = new Date(date);
        slotStart.setHours(startHour, startMin, 0, 0);

        const dayEnd = new Date(date);
        dayEnd.setHours(endHour, endMin, 0, 0);

        while (slotStart.getTime() + TOUR_SLOT_DURATION_MINUTES * 60 * 1000 <= dayEnd.getTime()) {
          const slotEnd = new Date(slotStart.getTime() + TOUR_SLOT_DURATION_MINUTES * 60 * 1000);

          if (slotStart.getTime() > now.getTime() + minLeadMs) {
            const key = `${slotStart.getTime()}-${slotEnd.getTime()}`;
            if (!seenKeys.has(key) && !isBlocked(slotStart, slotEnd)) {
              seenKeys.add(key);
              allSlots.push({ startTime: new Date(slotStart), endTime: new Date(slotEnd) });
            }
          }

          slotStart = new Date(slotStart.getTime() + TOUR_SLOT_DURATION_MINUTES * 60 * 1000);
        }
      }
    }

    allSlots.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
    return allSlots;
  }

  async requestSoftLock(
    tenantId: string,
    prospectId: string,
    unitId: string,
    startTimeUtc: Date,
    endTimeUtc: Date
  ): Promise<SoftLockResult> {
    const availCheck = await this.checkAvailability(tenantId, unitId, startTimeUtc, endTimeUtc);

    if (!availCheck.available) {
      return {
        success: false,
        reason: availCheck.reason,
      };
    }

    const settings = await storage.getTenantSettings(tenantId);
    const ttlMinutes = settings.softLockDurationMinutes || DEFAULT_SOFT_LOCK_TTL_MINUTES;
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    const cacheEntry: InsertAvailabilityCache = {
      tenantId,
      unitId,
      startTimeUtc,
      endTimeUtc,
      status: "SOFT_LOCK",
      source: `NEGOTIATION:${prospectId}`,
      lockExpiresAt: expiresAt,
    };
    const createdEntry = await storage.createAvailabilityEntry(cacheEntry);

    const softLock: InsertSoftLock = {
      tenantId,
      prospectId,
      slotId: createdEntry.id,
      expiresAt: expiresAt,
    };
    const createdLock = await storage.createSoftLock(softLock);

    console.log(`🔒 Soft lock granted for ${prospectId} on unit ${unitId} (expires: ${expiresAt.toISOString()})`);

    return {
      success: true,
      lockId: createdLock.id,
      expiresAt,
    };
  }

  async expireSoftLocks() {
    const expiredLocks = await storage.getExpiredSoftLocks();
    for (const lock of expiredLocks) {
      await storage.updateAvailabilityEntryStatus(lock.slotId, "AVAILABLE");
      await storage.deleteSoftLock(lock.id);
      console.log(`🧹 Expired soft lock ${lock.id} - slot ${lock.slotId} returned to AVAILABLE`);
    }
    if (expiredLocks.length > 0) {
      console.log(`🧹 Cleaned up ${expiredLocks.length} expired soft locks`);
    }
  }

  async releaseOtherLocksForProspect(prospectId: string, keepSlotId: string): Promise<number> {
    const allLocks = await storage.getSoftLocksByProspectId(prospectId);
    let releasedCount = 0;
    for (const lock of allLocks) {
      if (lock.slotId !== keepSlotId) {
        await this.breakSoftLock(lock.id);
        releasedCount++;
      }
    }
    if (releasedCount > 0) {
      console.log(`🔓 Released ${releasedCount} other soft locks for prospect ${prospectId}`);
    }
    return releasedCount;
  }

  async breakSoftLock(lockId: string): Promise<boolean> {
    try {
      const lock = await storage.getSoftLockById(lockId);
      if (lock) {
        await storage.deleteSoftLock(lockId);
        await storage.deleteAvailabilityEntry(lock.slotId);
        console.log(`🔓 Soft lock ${lockId} and paired availability entry manually broken`);
        return true;
      }

      const availDeleted = await storage.deleteAvailabilityEntry(lockId);
      if (availDeleted) {
        console.log(`🔓 Soft lock (availability) ${lockId} manually broken`);
        return true;
      }

      console.log(`🔓 No lock found with id ${lockId}`);
      return false;
    } catch (error) {
      console.error(`Failed to break soft lock ${lockId}:`, error);
      return false;
    }
  }

  async createManualBlock(tenantId: string, unitId: string, startTimeUtc: Date, endTimeUtc: Date, reason: string): Promise<void> {
    const blockEntry: InsertAvailabilityCache = {
      tenantId,
      unitId,
      startTimeUtc,
      endTimeUtc,
      status: "PMS_BLOCKED",
      source: `MANUAL:${reason}`,
      lockExpiresAt: null,
    };

    await storage.createAvailabilityEntry(blockEntry);
    console.log(`🚫 Manual block created for unit ${unitId} from ${startTimeUtc.toISOString()} to ${endTimeUtc.toISOString()}`);
  }
}

export const availabilityEngine = new AvailabilityEngine();
