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

    await storage.updateAvailabilityEntryStatus(softLock.slotId, "BOOKED");
    await storage.deleteSoftLock(softLockId);

    const appointment: PMSAppointment = {
      unitId: availabilityEntry.unitId,
      startTimeUtc: availabilityEntry.startTimeUtc,
      endTimeUtc: availabilityEntry.endTimeUtc,
      prospectName,
      prospectPhone,
      notes,
    };

    const queueId = writeBackQueue.enqueue(prospectId, availabilityEntry.unitId, appointment);

    const conversation = await storage.getLeadConversation(prospectId);
    if (conversation) {
      await storage.updateLeadConversationState(prospectId, "CONFIRMING");
    }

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
