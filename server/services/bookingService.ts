import { storage, db } from "../storage";
import { availabilityEngine } from "./availabilityEngine";
import { writeBackQueue, type PMSAppointment } from "./pmsAdapter";
import { availabilityCache, softLocks, leadConversations } from "@shared/schema";
import { eq } from "drizzle-orm";

export interface ConfirmBookingRequest {
  softLockId: string;
  prospectId: string;
  prospectName?: string;
  prospectPhone?: string;
  notes?: string;
}

export interface ConfirmBookingResult {
  success: boolean;
  bookingId?: string;
  queueId?: string;
  reason?: string;
}

export class BookingService {
  constructor() {
    writeBackQueue.setCompletionCallback(async (prospectId, unitId, success) => {
      await this.handlePmsSyncComplete(prospectId, unitId, success);
    });
  }

  async handlePmsSyncComplete(prospectId: string, unitId: string, success: boolean): Promise<void> {
    const conversation = await storage.getLeadConversation(prospectId);
    if (conversation && conversation.state === "CONFIRMING") {
      const newState = success ? "SYNCED" : "CONFIRMING";
      const pmsSyncStatus = success ? "SYNCED" : "FAILED";
      await storage.updateLeadConversationState(prospectId, newState, pmsSyncStatus);
      console.log(`[BookingService] 📤 PMS sync ${success ? "completed" : "failed"} for prospect ${prospectId}`);
    }
  }

  async confirmBooking(request: ConfirmBookingRequest): Promise<ConfirmBookingResult> {
    const { softLockId, prospectId, prospectName, prospectPhone, notes } = request;

    const softLock = await storage.getSoftLockById(softLockId);
    if (!softLock) {
      return {
        success: false,
        reason: "Soft lock not found or expired",
      };
    }

    if (new Date(softLock.expiresAt) < new Date()) {
      await availabilityEngine.breakSoftLock(softLockId);
      return {
        success: false,
        reason: "Soft lock has expired",
      };
    }

    const availabilityEntry = await storage.getAvailabilityEntryById(softLock.slotId);
    if (!availabilityEntry) {
      return {
        success: false,
        reason: "Associated availability slot not found",
      };
    }

    try {
      await db.transaction(async (tx) => {
        await tx.update(availabilityCache)
          .set({ status: "BOOKED" })
          .where(eq(availabilityCache.id, softLock.slotId));
        
        await tx.delete(softLocks)
          .where(eq(softLocks.id, softLockId));
        
        await tx.update(leadConversations)
          .set({ state: "CONFIRMING", pmsSyncStatus: "PENDING" })
          .where(eq(leadConversations.prospectId, prospectId));
      });
    } catch (error) {
      console.error(`[BookingService] Transaction failed:`, error);
      return {
        success: false,
        reason: "Failed to confirm booking due to database error",
      };
    }

    const appointment: PMSAppointment = {
      unitId: availabilityEntry.unitId,
      startTimeUtc: availabilityEntry.startTimeUtc,
      endTimeUtc: availabilityEntry.endTimeUtc,
      prospectName,
      prospectPhone,
      notes,
    };

    const queueId = writeBackQueue.enqueue(prospectId, availabilityEntry.unitId, appointment);

    console.log(`✅ Booking confirmed for prospect ${prospectId} on unit ${availabilityEntry.unitId}`);

    return {
      success: true,
      bookingId: softLock.slotId,
      queueId,
    };
  }

  async getBookingsForUnit(unitId: string, startDate: Date, endDate: Date) {
    return storage.getAvailabilityForUnit(unitId, startDate, endDate);
  }

  async cancelBooking(bookingId: string): Promise<boolean> {
    const entry = await storage.getAvailabilityEntryById(bookingId);
    if (!entry || entry.status !== "BOOKED") {
      return false;
    }

    await storage.deleteAvailabilityEntry(bookingId);
    console.log(`🚫 Booking ${bookingId} cancelled`);
    return true;
  }
}

export const bookingService = new BookingService();
