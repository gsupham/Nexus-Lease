import { storage } from "../storage";
import { availabilityEngine } from "./availabilityEngine";
import { writeBackQueue, type PMSAppointment } from "./pmsAdapter";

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
    writeBackQueue.setCompletionCallback(async (prospectId, entityId, success) => {
      await this.handlePmsSyncComplete(prospectId, entityId, success);
    });
  }

  async handlePmsSyncComplete(prospectId: string, entityId: string, success: boolean): Promise<void> {
    const conversation = await storage.getLeadConversation(prospectId);
    if (conversation && conversation.currentState === "CONFIRMING") {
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
      await storage.confirmBookingTransaction(softLock.slotId, softLockId, prospectId);
      
      await availabilityEngine.releaseOtherLocksForProspect(prospectId, softLock.slotId);
    } catch (error) {
      console.error(`[BookingService] Transaction failed:`, error);
      return {
        success: false,
        reason: "Failed to confirm booking due to database error",
      };
    }

    const entityId = availabilityEntry.unitId || availabilityEntry.propertyId || 'unknown';
    const appointment: PMSAppointment = {
      entityId: entityId,
      startTimeUtc: availabilityEntry.startTimeUtc,
      endTimeUtc: availabilityEntry.endTimeUtc,
      prospectName,
      prospectPhone,
      notes,
    };

    const queueId = writeBackQueue.enqueue(prospectId, entityId, appointment);

    console.log(`Booking confirmed for prospect ${prospectId} at property ${availabilityEntry.propertyId}`);

    return {
      success: true,
      bookingId: softLock.slotId,
      queueId,
    };
  }

  async getBookingsForProperty(tenantId: string, propertyId: string, startDate: Date, endDate: Date) {
    return storage.getBookedSlotsForProperty(tenantId, propertyId, startDate, endDate);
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
