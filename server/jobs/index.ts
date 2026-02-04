import { startSoftLockCleanup } from "./softLockCleanup";

export function startAllJobs(): void {
  console.log("🚀 Starting background jobs...");
  startSoftLockCleanup();
  console.log("✅ All background jobs started");
}
