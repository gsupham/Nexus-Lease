import { db } from "../../data/storage";
import { sql } from "drizzle-orm";
import { writeBackQueue } from "../scheduling/pmsAdapter";

interface HealthStatus {
  status: "healthy" | "degraded" | "unhealthy";
  timestamp: string;
  uptime: number;
  checks: {
    database: { status: string; latencyMs?: number; error?: string };
    pmsQueue: { status: string; size: number; oldestItemAge?: number };
  };
}

const startTime = Date.now();

export async function getHealthStatus(): Promise<HealthStatus> {
  const checks: HealthStatus["checks"] = {
    database: { status: "unknown" },
    pmsQueue: { status: "unknown", size: 0 },
  };

  let overallStatus: HealthStatus["status"] = "healthy";

  const dbStart = Date.now();
  try {
    await db.execute(sql`SELECT 1`);
    checks.database = { status: "healthy", latencyMs: Date.now() - dbStart };
  } catch (error) {
    checks.database = { 
      status: "unhealthy", 
      error: error instanceof Error ? error.message : "Unknown error" 
    };
    overallStatus = "unhealthy";
  }

  const queueStatus = writeBackQueue.getQueueStatus();
  const oldestItem = queueStatus.items.reduce((oldest, item) => {
    const age = Date.now() - new Date(item.createdAt).getTime();
    return age > oldest ? age : oldest;
  }, 0);

  if (queueStatus.size > 500) {
    checks.pmsQueue = { status: "unhealthy", size: queueStatus.size, oldestItemAge: oldestItem };
    overallStatus = "unhealthy";
  } else if (queueStatus.size > 100) {
    checks.pmsQueue = { status: "degraded", size: queueStatus.size, oldestItemAge: oldestItem };
    if (overallStatus === "healthy") overallStatus = "degraded";
  } else {
    checks.pmsQueue = { status: "healthy", size: queueStatus.size, oldestItemAge: oldestItem };
  }

  return {
    status: overallStatus,
    timestamp: new Date().toISOString(),
    uptime: Math.floor((Date.now() - startTime) / 1000),
    checks,
  };
}
