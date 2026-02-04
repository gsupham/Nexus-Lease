import { availabilityEngine } from "../services/availabilityEngine";

const CLEANUP_INTERVAL_MS = 10 * 1000;

let cleanupInterval: NodeJS.Timeout | null = null;

export function startSoftLockCleanup(): void {
  if (cleanupInterval) {
    console.log("⚠️ Soft lock cleanup job already running");
    return;
  }

  cleanupInterval = setInterval(() => {
    availabilityEngine.expireSoftLocks();
  }, CLEANUP_INTERVAL_MS);

  console.log(`🧹 Soft lock cleanup job started (interval: ${CLEANUP_INTERVAL_MS / 1000}s)`);
}

export function stopSoftLockCleanup(): void {
  if (cleanupInterval) {
    clearInterval(cleanupInterval);
    cleanupInterval = null;
    console.log("🧹 Soft lock cleanup job stopped");
  }
}
