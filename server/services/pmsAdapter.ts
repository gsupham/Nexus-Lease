// ============================================================================
// PMS ADAPTER (Property Management System Integration)
// ============================================================================
// Abstracts the connection to external PMS systems (e.g., Yardi, RealPage).
// Currently uses a MockPMSProvider for development — swap it out for a real
// adapter when integrating with production PMS.
//
// NAMING: "entityId" was previously "unitId" but was renamed during the
// property-centric migration. Since tours can be either property-level or
// unit-level depending on the PMS, "entityId" is a generic identifier that
// could represent either a property or unit in the external system.
//
// WriteBackQueue: Confirmed bookings are enqueued for async push to the PMS.
// Retries up to 3 times with a completion callback that updates the lead
// conversation's pmsSyncStatus (SYNCED or FAILED).
// ============================================================================

export interface PMSAppointment {
  entityId: string;
  startTimeUtc: Date;
  endTimeUtc: Date;
  prospectName?: string;
  prospectPhone?: string;
  notes?: string;
}

export interface PMSAdapter {
  name: string;
  pushAppointment(appointment: PMSAppointment): Promise<boolean>;
  fetchBlockedSlots(entityId: string, startDate: Date, endDate: Date): Promise<PMSAppointment[]>;
}

export class MockPMSProvider implements PMSAdapter {
  name = "MockPMS";
  private appointments: Map<string, PMSAppointment[]> = new Map();

  async pushAppointment(appointment: PMSAppointment): Promise<boolean> {
    console.log(`[MockPMS] 📤 Pushing appointment to PMS:`, {
      entityId: appointment.entityId,
      startTime: appointment.startTimeUtc.toISOString(),
      prospectName: appointment.prospectName,
    });

    if (Math.random() > 0.95) {
      console.log(`[MockPMS] ❌ Simulated failure (5% chance)`);
      return false;
    }

    const entityAppointments = this.appointments.get(appointment.entityId) || [];
    entityAppointments.push(appointment);
    this.appointments.set(appointment.entityId, entityAppointments);

    console.log(`[MockPMS] ✅ Appointment successfully written to PMS`);
    return true;
  }

  async fetchBlockedSlots(entityId: string, startDate: Date, endDate: Date): Promise<PMSAppointment[]> {
    const entityAppointments = this.appointments.get(entityId) || [];
    return entityAppointments.filter(
      appt =>
        appt.startTimeUtc >= startDate &&
        appt.endTimeUtc <= endDate
    );
  }
}

export interface WriteBackQueueItem {
  id: string;
  prospectId: string;
  entityId: string;
  appointment: PMSAppointment;
  attempts: number;
  maxAttempts: number;
  createdAt: Date;
  lastAttemptAt?: Date;
}

export type SyncCompletionCallback = (prospectId: string, entityId: string, success: boolean) => Promise<void>;

export class WriteBackQueue {
  private queue: Map<string, WriteBackQueueItem> = new Map();
  private adapter: PMSAdapter;
  private processing = false;
  private onComplete?: SyncCompletionCallback;

  constructor(adapter: PMSAdapter) {
    this.adapter = adapter;
  }

  setCompletionCallback(callback: SyncCompletionCallback) {
    this.onComplete = callback;
  }

  enqueue(prospectId: string, entityId: string, appointment: PMSAppointment): string {
    const id = `wbq_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const item: WriteBackQueueItem = {
      id,
      prospectId,
      entityId,
      appointment,
      attempts: 0,
      maxAttempts: 3,
      createdAt: new Date(),
    };

    this.queue.set(id, item);
    console.log(`[WriteBackQueue] 📝 Enqueued appointment for prospect ${prospectId}`);
    
    if (!this.processing) {
      this.processQueue();
    }

    return id;
  }

  async processQueue() {
    if (this.processing) return;
    this.processing = true;

    console.log(`[WriteBackQueue] ⚙️  Processing ${this.queue.size} items...`);

    for (const [id, item] of Array.from(this.queue.entries())) {
      if (item.attempts >= item.maxAttempts) {
        console.log(`[WriteBackQueue] ⛔ Max attempts reached for ${id}, removing from queue`);
        this.queue.delete(id);
        continue;
      }

      item.attempts++;
      item.lastAttemptAt = new Date();

      try {
        const success = await this.adapter.pushAppointment(item.appointment);
        if (success) {
          console.log(`[WriteBackQueue] ✅ Successfully pushed ${id} to ${this.adapter.name}`);
          this.queue.delete(id);
          if (this.onComplete) {
            await this.onComplete(item.prospectId, item.entityId, true);
          }
        } else {
          console.log(`[WriteBackQueue] ⚠️  Push failed for ${id}, attempt ${item.attempts}/${item.maxAttempts}`);
          if (item.attempts >= item.maxAttempts && this.onComplete) {
            await this.onComplete(item.prospectId, item.entityId, false);
          }
        }
      } catch (error) {
        console.error(`[WriteBackQueue] ❌ Error processing ${id}:`, error);
        if (item.attempts >= item.maxAttempts && this.onComplete) {
          await this.onComplete(item.prospectId, item.entityId, false);
        }
      }
    }

    this.processing = false;
    console.log(`[WriteBackQueue] ✓ Queue processing complete. ${this.queue.size} items remaining.`);
  }

  getQueueStatus() {
    return {
      size: this.queue.size,
      items: Array.from(this.queue.values()).map(item => ({
        id: item.id,
        prospectId: item.prospectId,
        entityId: item.entityId,
        attempts: item.attempts,
        maxAttempts: item.maxAttempts,
        createdAt: item.createdAt,
        lastAttemptAt: item.lastAttemptAt,
      })),
    };
  }
}

export const pmsAdapter = new MockPMSProvider();
export const writeBackQueue = new WriteBackQueue(pmsAdapter);
