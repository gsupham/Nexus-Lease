import { storage } from "../storage";
import type { InsertAvailabilityCache, InsertSoftLock } from "@shared/schema";

const DEFAULT_SOFT_LOCK_TTL_MINUTES = 10;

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
