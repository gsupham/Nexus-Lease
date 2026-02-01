import { storage } from "../storage";
import type { InsertProperty, InsertUnit, InsertAgent, InsertAvailabilityCache } from "@shared/schema";

const TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Phoenix",
];

const PROPERTY_NAMES = [
  "Riverside Towers",
  "Oakwood Commons",
  "Sunset Plaza",
  "Harbor View Estates",
  "Greenfield Apartments",
];

const UNIT_STATUSES: Array<"Vacant" | "Occupied" | "Notice"> = ["Vacant", "Occupied", "Notice"];

function randomChoice<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export async function seedMockData() {
  console.log("🌱 Starting mock data seeding...");

  const propertyIds: string[] = [];

  for (let i = 0; i < 5; i++) {
    const property: InsertProperty = {
      name: PROPERTY_NAMES[i],
      address: `${randomInt(100, 9999)} ${randomChoice(["Oak", "Pine", "Maple", "Elm", "Cedar"])} Street, ${randomChoice(["Boston", "Austin", "Denver", "Seattle", "Phoenix"])}, ${randomChoice(["MA", "TX", "CO", "WA", "AZ"])} ${randomInt(10000, 99999)}`,
      timezone: TIMEZONES[i],
    };

    const createdProperty = await storage.createProperty(property);
    propertyIds.push(createdProperty.id);
    console.log(`  ✓ Created property: ${createdProperty.name}`);

    const agentNames = [
      `${randomChoice(["John", "Jane", "Mike", "Sarah", "David"])} ${randomChoice(["Smith", "Johnson", "Williams", "Brown", "Jones"])}`,
      `${randomChoice(["Emily", "Chris", "Amanda", "Robert", "Lisa"])} ${randomChoice(["Davis", "Miller", "Wilson", "Moore", "Taylor"])}`,
    ];

    for (const agentName of agentNames) {
      const agent: InsertAgent = {
        name: agentName,
        email: `${agentName.toLowerCase().replace(" ", ".")}@${createdProperty.name.toLowerCase().replace(" ", "")}.com`,
        propertyIdLink: createdProperty.id,
        calendarUri: null,
      };
      await storage.createAgent(agent);
    }

    const unitIds: string[] = [];
    const floorPlanMap: Record<number, string> = {
      0: "Studio",
      1: "1BR/1BA",
      2: "2BR/1BA",
      3: "3BR/2BA",
    };
    const amenityOptions = ["Washer/Dryer", "Dishwasher", "Balcony", "Patio", "Walk-in Closet", "Hardwood Floors", "Stainless Appliances", "Central AC", "Pet Friendly"];
    
    for (let j = 1; j <= 20; j++) {
      const bedrooms = randomInt(0, 3);
      const bathrooms = bedrooms === 0 ? "1" : bedrooms === 1 ? "1" : `${randomInt(1, 2)}`;
      const selectedAmenities = amenityOptions
        .filter(() => Math.random() > 0.6)
        .slice(0, randomInt(2, 5));
      
      const unit: InsertUnit = {
        propertyId: createdProperty.id,
        unitNumber: `${randomChoice(["A", "B", "C", "D"])}${j.toString().padStart(2, "0")}`,
        status: randomChoice(UNIT_STATUSES),
        currentRent: randomInt(1200, 3500),
        bedrooms,
        bathrooms,
        sqft: bedrooms === 0 ? randomInt(400, 600) : randomInt(600 + bedrooms * 200, 800 + bedrooms * 300),
        floorPlan: floorPlanMap[bedrooms],
        amenities: selectedAmenities,
      };

      const createdUnit = await storage.createUnit(unit);
      unitIds.push(createdUnit.id);

      if (createdUnit.status === "Vacant" && Math.random() > 0.5) {
        const now = new Date();
        const randomDaysAhead = randomInt(1, 14);
        const startDate = new Date(now.getTime() + randomDaysAhead * 24 * 60 * 60 * 1000);
        startDate.setHours(randomInt(9, 16), 0, 0, 0);
        const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);

        const availEntry: InsertAvailabilityCache = {
          unitId: createdUnit.id,
          startTimeUtc: startDate,
          endTimeUtc: endDate,
          status: Math.random() > 0.7 ? "BOOKED" : "AVAILABLE",
          source: "PMS",
          expiresAtUtc: null,
        };
        await storage.createAvailabilityEntry(availEntry);
      }
    }

    console.log(`    ✓ Created 20 units and 2 agents for ${createdProperty.name}`);
  }

  console.log("✅ Mock data seeding complete!");
  console.log(`   - ${propertyIds.length} properties`);
  console.log(`   - ${propertyIds.length * 20} units`);
  console.log(`   - ${propertyIds.length * 2} agents`);
}

export async function simulateInboundLead() {
  const prospectId = `lead_${Date.now()}_${randomInt(1000, 9999)}`;
  const allUnits = await storage.getUnits();
  const vacantUnits = allUnits.filter(u => u.status === "Vacant");
  
  if (vacantUnits.length === 0) {
    console.log("⚠️  No vacant units available for lead simulation");
    return;
  }

  const targetUnit = randomChoice(vacantUnits);
  
  await storage.createOrUpdateLeadConversation({
    prospectId,
    lastMessage: "Hi, I'm interested in viewing a unit. When is available?",
    currentState: "INQUIRY",
    writeBackSuccess: 0,
    activeUnitId: targetUnit.id,
  });

  console.log(`📩 Simulated inbound lead: ${prospectId} for unit ${targetUnit.unitNumber}`);
}

export async function simulateRandomPMSUpdate() {
  const allUnits = await storage.getUnits();
  const randomUnit = randomChoice(allUnits);

  const now = new Date();
  const randomDaysAhead = randomInt(1, 7);
  const startDate = new Date(now.getTime() + randomDaysAhead * 24 * 60 * 60 * 1000);
  startDate.setHours(randomInt(10, 15), 0, 0, 0);
  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);

  const availEntry: InsertAvailabilityCache = {
    unitId: randomUnit.id,
    startTimeUtc: startDate,
    endTimeUtc: endDate,
    status: "PMS_BLOCKED",
    source: "PMS_EXTERNAL",
    expiresAtUtc: null,
  };

  await storage.createAvailabilityEntry(availEntry);
  console.log(`🔒 Simulated PMS block for unit ${randomUnit.unitNumber} at ${startDate.toISOString()}`);
}
