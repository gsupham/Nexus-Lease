import { storage } from "../storage";
import type { InsertProperty, InsertUnit, InsertAgent, InsertAvailabilityCache, InsertLeadConversation, InsertMessage } from "@shared/schema";

export const DEFAULT_TENANT_ID = "default-tenant-001";

const PROPERTY_CONFIGS = [
  { name: "Riverside Towers", city: "Seattle", state: "WA", timezone: "America/Los_Angeles" },
  { name: "Oakwood Commons", city: "Boston", state: "MA", timezone: "America/New_York" },
  { name: "Sunset Plaza", city: "Denver", state: "CO", timezone: "America/Denver" },
  { name: "Harbor View Estates", city: "Austin", state: "TX", timezone: "America/Chicago" },
  { name: "Greenfield Apartments", city: "Phoenix", state: "AZ", timezone: "America/Phoenix" },
  { name: "Capitol Hill Residences", city: "Austin", state: "TX", timezone: "America/Chicago" },
  { name: "Congress Avenue Lofts", city: "Austin", state: "TX", timezone: "America/Chicago" },
  { name: "Lake Travis Landing", city: "Austin", state: "TX", timezone: "America/Chicago" },
  { name: "Beacon Hill Place", city: "Boston", state: "MA", timezone: "America/New_York" },
  { name: "Back Bay Suites", city: "Boston", state: "MA", timezone: "America/New_York" },
  { name: "Mile High Flats", city: "Denver", state: "CO", timezone: "America/Denver" },
  { name: "Cherry Creek Commons", city: "Denver", state: "CO", timezone: "America/Denver" },
  { name: "Ballard Heights", city: "Seattle", state: "WA", timezone: "America/Los_Angeles" },
  { name: "Capitol Hill Urban", city: "Seattle", state: "WA", timezone: "America/Los_Angeles" },
  { name: "Camelback Ridge", city: "Phoenix", state: "AZ", timezone: "America/Phoenix" },
  { name: "Scottsdale Palms", city: "Phoenix", state: "AZ", timezone: "America/Phoenix" },
  { name: "Desert Vista Apartments", city: "Phoenix", state: "AZ", timezone: "America/Phoenix" },
];

const UNIT_STATUSES: Array<"Vacant" | "Occupied" | "Notice"> = ["Vacant", "Occupied", "Notice"];

const LEAD_SOURCES = ["SMS", "PHONE", "APARTMENTS_COM", "FACEBOOK", "ZILLOW", "WALK_IN", "OTHER"] as const;
const LEAD_STATES = ["INQUIRY", "QUALIFYING", "OFFERING", "SOFT_LOCKED", "CONFIRMING", "SYNCED", "CANCELLED", "EXPIRED"] as const;

const FIRST_NAMES = ["Michael", "Jennifer", "David", "Sarah", "James", "Emily", "Robert", "Jessica", "Daniel", "Ashley"];
const LAST_NAMES = ["Garcia", "Martinez", "Johnson", "Williams", "Brown", "Davis", "Miller", "Wilson", "Anderson", "Taylor"];

const INITIAL_MESSAGES = [
  "Hi, I saw your listing and I'm interested in scheduling a tour",
  "Hello! Do you have any 2BR units available?",
  "I'm looking to move next month. What's your availability?",
  "Can I schedule a showing for this weekend?",
  "Interested in your apartments. What are the rates?",
  "Hey, I found you on Apartments.com. Still available?",
  "Looking for a pet-friendly unit. Do you allow dogs?",
];

function randomChoice<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export async function seedMockData() {
  console.log("🌱 Starting mock data seeding...");

  const propertyIds: string[] = [];

  for (let i = 0; i < PROPERTY_CONFIGS.length; i++) {
    const config = PROPERTY_CONFIGS[i];
    const streetNames = ["Oak", "Pine", "Maple", "Elm", "Cedar", "Birch", "Willow", "Spruce", "Ash", "Walnut"];
    const streetTypes = ["Street", "Avenue", "Boulevard", "Drive", "Lane", "Way", "Place", "Court"];
    const property: InsertProperty = {
      tenantId: DEFAULT_TENANT_ID,
      name: config.name,
      address: `${randomInt(100, 9999)} ${randomChoice(streetNames)} ${randomChoice(streetTypes)}, ${config.city}, ${config.state} ${randomInt(10000, 99999)}`,
      timezone: config.timezone,
      isPublished: "true",
      headline: `Modern living in the heart of ${config.city}`,
      publicDescription: `${config.name} offers contemporary apartment living with premium amenities. Located in a vibrant neighborhood with easy access to dining, shopping, and entertainment. Our community features modern finishes, spacious floor plans, and a welcoming atmosphere.`,
    };

    const createdProperty = await storage.createProperty(property);
    propertyIds.push(createdProperty.id);
    console.log(`  ✓ Created property: ${createdProperty.name}`);

    const agentNames = [
      `${randomChoice(["John", "Jane", "Mike", "Sarah", "David"])} ${randomChoice(["Smith", "Johnson", "Williams", "Brown", "Jones"])}`,
      `${randomChoice(["Emily", "Chris", "Amanda", "Robert", "Lisa"])} ${randomChoice(["Davis", "Miller", "Wilson", "Moore", "Taylor"])}`,
    ];

    for (const agentName of agentNames) {
      const spaceIdx = agentName.indexOf(" ");
      const agentFirstName = spaceIdx >= 0 ? agentName.substring(0, spaceIdx) : agentName;
      const agentLastName = spaceIdx >= 0 ? agentName.substring(spaceIdx + 1) : "";
      const workSchedule = {
        monday: { start: "09:00", end: "17:00", enabled: true },
        tuesday: { start: "09:00", end: "17:00", enabled: true },
        wednesday: { start: "09:00", end: "17:00", enabled: true },
        thursday: { start: "09:00", end: "17:00", enabled: true },
        friday: { start: "09:00", end: "17:00", enabled: true },
        saturday: { start: "10:00", end: "14:00", enabled: Math.random() > 0.5 },
        sunday: { start: "00:00", end: "00:00", enabled: false },
      };
      
      const agent: InsertAgent = {
        tenantId: DEFAULT_TENANT_ID,
        firstName: agentFirstName,
        lastName: agentLastName,
        email: `${agentFirstName.toLowerCase()}.${agentLastName.toLowerCase()}@${createdProperty.name.toLowerCase().replace(" ", "")}.com`,
        phone: `+1${randomInt(200, 999)}${randomInt(100, 999)}${randomInt(1000, 9999)}`,
        propertyIdLink: createdProperty.id,
        calendarUri: null,
        workSchedule: workSchedule,
      };
      const createdAgent = await storage.createAgent(agent);
      await storage.assignAgentToProperty({ tenantId: DEFAULT_TENANT_ID, agentId: createdAgent.id, propertyId: createdProperty.id });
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
      
      const unitNumber = `${randomChoice(["A", "B", "C", "D"])}${j.toString().padStart(2, "0")}`;
      const unitHeadlines: Record<number, string[]> = {
        0: ["Cozy studio perfect for city living", "Efficient studio with modern finishes"],
        1: ["Bright 1-bedroom with great natural light", "Spacious 1-bedroom with updated kitchen"],
        2: ["Family-friendly 2-bedroom with open layout", "Generous 2-bedroom with in-unit laundry"],
        3: ["Expansive 3-bedroom with plenty of storage", "Premium 3-bedroom corner unit"],
      };
      const unit: InsertUnit = {
        tenantId: DEFAULT_TENANT_ID,
        propertyId: createdProperty.id,
        unitNumber,
        status: randomChoice(UNIT_STATUSES),
        currentRent: randomInt(1200, 3500),
        bedrooms,
        bathrooms,
        sqft: bedrooms === 0 ? randomInt(400, 600) : randomInt(600 + bedrooms * 200, 800 + bedrooms * 300),
        floorPlan: floorPlanMap[bedrooms],
        amenities: selectedAmenities,
        isPublished: "true",
        headline: randomChoice(unitHeadlines[bedrooms]),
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
          tenantId: DEFAULT_TENANT_ID,
          unitId: createdUnit.id,
          startTimeUtc: startDate,
          endTimeUtc: endDate,
          status: Math.random() > 0.7 ? "BOOKED" : "AVAILABLE",
          source: "PMS",
        };
        await storage.createAvailabilityEntry(availEntry);
      }
    }

    console.log(`    ✓ Created 20 units and 2 agents for ${createdProperty.name}`);
  }

  console.log("✅ Property/Unit seeding complete!");
  console.log(`   - ${propertyIds.length} properties`);
  console.log(`   - ${propertyIds.length * 20} units`);
  console.log(`   - ${propertyIds.length * 2} agents`);

  await seedMockLeads();
}

async function seedMockLeads() {
  console.log("🌱 Seeding mock leads...");
  
  const allUnits = await storage.getUnits(DEFAULT_TENANT_ID);
  const vacantUnits = allUnits.filter(u => u.status === "Vacant");
  const agents = await storage.getAgents(DEFAULT_TENANT_ID);
  
  const leadCount = 25;
  
  for (let i = 0; i < leadCount; i++) {
    const firstName = randomChoice(FIRST_NAMES);
    const lastName = randomChoice(LAST_NAMES);
    const source = randomChoice([...LEAD_SOURCES]);
    const state = randomChoice([...LEAD_STATES]);
    const targetUnit = vacantUnits.length > 0 ? randomChoice(vacantUnits) : null;
    const assignedAgent = agents.length > 0 && Math.random() > 0.3 ? randomChoice(agents) : null;
    
    const phone = `+1${randomInt(200, 999)}${randomInt(100, 999)}${randomInt(1000, 9999)}`;
    const prospectId = `lead_${Date.now()}_${randomInt(1000, 9999)}_${i}`;
    
    const lead: InsertLeadConversation = {
      tenantId: DEFAULT_TENANT_ID,
      prospectId,
      prospectName: `${firstName} ${lastName}`,
      prospectPhone: phone,
      prospectEmail: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@email.com`,
      source,
      lastMessage: randomChoice(INITIAL_MESSAGES),
      currentState: state,
      pmsSyncStatus: state === "SYNCED" ? "SYNCED" : "NOT_APPLICABLE",
      activeUnitId: targetUnit?.id || null,
      assignedAgentId: assignedAgent?.id || null,
    };
    
    const createdLead = await storage.createOrUpdateLeadConversation(lead);
    
    const messageCount = randomInt(1, 5);
    for (let m = 0; m < messageCount; m++) {
      const isInbound = m % 2 === 0;
      await storage.createMessage({
        tenantId: DEFAULT_TENANT_ID,
        conversationId: createdLead.id,
        direction: isInbound ? "INBOUND" : "OUTBOUND",
        content: isInbound 
          ? randomChoice(INITIAL_MESSAGES) 
          : `Thanks for reaching out! I'd be happy to help you find the right unit. ${m > 0 ? "Let me check availability for you." : ""}`,
        senderType: isInbound ? "PROSPECT" : "AI",
      });
    }
  }
  
  console.log(`✅ Created ${leadCount} sample leads with messages`);
}

export async function simulateInboundLead() {
  const prospectId = `lead_${Date.now()}_${randomInt(1000, 9999)}`;
  const allUnits = await storage.getUnits(DEFAULT_TENANT_ID);
  const vacantUnits = allUnits.filter(u => u.status === "Vacant");
  
  if (vacantUnits.length === 0) {
    console.log("⚠️  No vacant units available for lead simulation");
    return;
  }

  const targetUnit = randomChoice(vacantUnits);
  const firstName = randomChoice(FIRST_NAMES);
  const lastName = randomChoice(LAST_NAMES);
  const source = randomChoice([...LEAD_SOURCES]);
  const phone = `+1${randomInt(200, 999)}${randomInt(100, 999)}${randomInt(1000, 9999)}`;
  const message = randomChoice(INITIAL_MESSAGES);
  
  const lead = await storage.createOrUpdateLeadConversation({
    tenantId: DEFAULT_TENANT_ID,
    prospectId,
    prospectName: `${firstName} ${lastName}`,
    prospectPhone: phone,
    prospectEmail: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@email.com`,
    source,
    lastMessage: message,
    currentState: "INQUIRY",
    pmsSyncStatus: "NOT_APPLICABLE",
    activeUnitId: targetUnit.id,
  });

  await storage.createMessage({
    tenantId: DEFAULT_TENANT_ID,
    conversationId: lead.id,
    direction: "INBOUND",
    content: message,
    senderType: "PROSPECT",
  });

  console.log(`📩 Simulated inbound lead: ${prospectId} (${source}) for unit ${targetUnit.unitNumber}`);
}

export async function simulateRandomPMSUpdate() {
  const allUnits = await storage.getUnits(DEFAULT_TENANT_ID);
  const randomUnit = randomChoice(allUnits);

  const now = new Date();
  const randomDaysAhead = randomInt(1, 7);
  const startDate = new Date(now.getTime() + randomDaysAhead * 24 * 60 * 60 * 1000);
  startDate.setHours(randomInt(10, 15), 0, 0, 0);
  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);

  const availEntry: InsertAvailabilityCache = {
    tenantId: DEFAULT_TENANT_ID,
    unitId: randomUnit.id,
    startTimeUtc: startDate,
    endTimeUtc: endDate,
    status: "PMS_BLOCKED",
    source: "PMS_EXTERNAL",
  };

  await storage.createAvailabilityEntry(availEntry);
  console.log(`🔒 Simulated PMS block for unit ${randomUnit.unitNumber} at ${startDate.toISOString()}`);
}
