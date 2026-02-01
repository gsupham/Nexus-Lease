import { storage } from "../storage";
import type { InsertAvailabilityCache, InsertActiveNegotiation } from "@shared/schema";

const SOFT_LOCK_TTL_MINUTES = 10;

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
  async checkAvailability(unitId: string, startTimeUtc: Date, endTimeUtc: Date): Promise<AvailabilityCheckResult> {
    const conflicts: string[] = [];

    const existingEntries = await storage.getAvailabilityForUnit(unitId, startTimeUtc, endTimeUtc);

    for (const entry of existingEntries) {
      if (entry.status === "BOOKED") {
        conflicts.push(`PMS booking exists at ${entry.startTimeUtc.toISOString()}`);
      }
      if (entry.status === "PMS_BLOCKED") {
        conflicts.push(`PMS blocked at ${entry.startTimeUtc.toISOString()}`);
      }
      if (entry.status === "SOFT_LOCK" && entry.expiresAtUtc && entry.expiresAtUtc > new Date()) {
        conflicts.push(`Soft lock active until ${entry.expiresAtUtc.toISOString()}`);
      }
    }

    const activeNegotiations = await storage.getActiveNegotiations(unitId);
    for (const nego of activeNegotiations) {
      if (nego.expiresAtUtc > new Date()) {
        if (
          !(nego.startTimeUtc >= endTimeUtc || new Date(nego.startTimeUtc.getTime() + 60 * 60 * 1000) <= startTimeUtc)
        ) {
          conflicts.push(`Active negotiation at ${nego.startTimeUtc.toISOString()}`);
        }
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
    prospectId: string,
    unitId: string,
    startTimeUtc: Date,
    endTimeUtc: Date
  ): Promise<SoftLockResult> {
    const availCheck = await this.checkAvailability(unitId, startTimeUtc, endTimeUtc);

    if (!availCheck.available) {
      return {
        success: false,
        reason: availCheck.reason,
      };
    }

    const expiresAt = new Date(Date.now() + SOFT_LOCK_TTL_MINUTES * 60 * 1000);

    const cacheEntry: InsertAvailabilityCache = {
      unitId,
      startTimeUtc,
      endTimeUtc,
      status: "SOFT_LOCK",
      source: `NEGOTIATION:${prospectId}`,
      expiresAtUtc: expiresAt,
    };
    const createdEntry = await storage.createAvailabilityEntry(cacheEntry);

    const negotiation: InsertActiveNegotiation = {
      prospectId,
      unitId,
      startTimeUtc,
      expiresAtUtc: expiresAt,
      status: "SOFT_LOCK",
    };
    const createdNego = await storage.createActiveNegotiation(negotiation);

    console.log(`🔒 Soft lock granted for ${prospectId} on unit ${unitId} (expires: ${expiresAt.toISOString()})`);

    return {
      success: true,
      lockId: createdNego.id,
      expiresAt,
    };
  }

  async expireSoftLocks() {
    await storage.expireSoftLocks();
    await storage.expireActiveNegotiations();
    console.log("🧹 Expired soft locks cleaned up");
  }

  async breakSoftLock(lockId: string): Promise<boolean> {
    try {
      const negotiation = await storage.getActiveNegotiationById(lockId);
      if (negotiation) {
        await storage.deleteActiveNegotiation(lockId);
        await storage.deleteAvailabilityBySoftLockSource(
          negotiation.unitId,
          negotiation.startTimeUtc,
          `NEGOTIATION:${negotiation.prospectId}`
        );
        console.log(`🔓 Soft lock (negotiation) ${lockId} and paired availability entry manually broken`);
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

  async createManualBlock(unitId: string, startTimeUtc: Date, endTimeUtc: Date, reason: string): Promise<void> {
    const blockEntry: InsertAvailabilityCache = {
      unitId,
      startTimeUtc,
      endTimeUtc,
      status: "PMS_BLOCKED",
      source: `MANUAL:${reason}`,
      expiresAtUtc: null,
    };

    await storage.createAvailabilityEntry(blockEntry);
    console.log(`🚫 Manual block created for unit ${unitId} from ${startTimeUtc.toISOString()} to ${endTimeUtc.toISOString()}`);
  }
}

export const availabilityEngine = new AvailabilityEngine();

setInterval(() => {
  availabilityEngine.expireSoftLocks();
}, 60 * 1000);
