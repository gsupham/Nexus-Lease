import { db } from "../storage";
import { tenants, users } from "@shared/schema";
import { hashPassword } from "../services/authService";
import { eq } from "drizzle-orm";

const DEFAULT_TENANT_ID = "default-tenant-001";
const DEFAULT_ADMIN_EMAIL = "admin@nexuslease.com";
const DEFAULT_ADMIN_PASSWORD = "admin123";

async function seedAdminUser() {
  console.log("🌱 Checking for default tenant and admin user...");

  const [existingTenant] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, DEFAULT_TENANT_ID))
    .limit(1);

  if (!existingTenant) {
    console.log("📦 Creating default tenant...");
    await db.insert(tenants).values({
      id: DEFAULT_TENANT_ID,
      name: "Demo Property Management",
      slug: "demo-pm",
    });
    console.log("✅ Default tenant created");
  } else {
    console.log("✅ Default tenant already exists");
  }

  const [existingAdmin] = await db
    .select()
    .from(users)
    .where(eq(users.email, DEFAULT_ADMIN_EMAIL))
    .limit(1);

  if (!existingAdmin) {
    console.log("👤 Creating admin user...");
    const passwordHash = await hashPassword(DEFAULT_ADMIN_PASSWORD);
    await db.insert(users).values({
      tenantId: DEFAULT_TENANT_ID,
      email: DEFAULT_ADMIN_EMAIL,
      passwordHash,
      name: "Admin User",
      role: "OWNER",
    });
    console.log("✅ Admin user created");
    console.log(`   Email: ${DEFAULT_ADMIN_EMAIL}`);
    console.log(`   Password: ${DEFAULT_ADMIN_PASSWORD}`);
  } else {
    console.log("✅ Admin user already exists");
  }

  console.log("🎉 Seed complete!");
  process.exit(0);
}

seedAdminUser().catch((error) => {
  console.error("❌ Seed failed:", error);
  process.exit(1);
});
