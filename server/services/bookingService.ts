// ============================================================================
// BOOKING SERVICE
// ============================================================================
// Handles PMS write-back callbacks (via WriteBackQueue completion),
// booking queries, and booking cancellation. Booking creation is handled
// by availabilityEngine.createDirectBooking().
// ============================================================================

import { storage } from "../storage";
import { writeBackQueue } from "./pmsAdapter";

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
