export interface AITaskDefinition {
  taskName: string;
  displayName: string;
  description: string;
  category: "search" | "info" | "scheduling" | "management";
  defaultEnabled: boolean;
  actionRegistryKeys: string[];
  disabledMessage: string;
}

export const aiTaskRegistry: Record<string, AITaskDefinition> = {
  SEARCH_PROPERTIES: {
    taskName: "SEARCH_PROPERTIES",
    displayName: "Search Properties",
    description: "Search for available rental units by location, bedrooms, and budget",
    category: "search",
    defaultEnabled: true,
    actionRegistryKeys: ["OFFER_UNITS"],
    disabledMessage: "I'm not able to search for properties right now. Please browse our listings on the website, or contact our leasing office for help.",
  },
  GET_UNIT_DETAILS: {
    taskName: "GET_UNIT_DETAILS",
    displayName: "Unit Details",
    description: "Provide detailed unit information including amenities, pricing, and photos",
    category: "info",
    defaultEnabled: true,
    actionRegistryKeys: [],
    disabledMessage: "I can't pull up unit details at the moment. Please visit the unit's page on our website for full information.",
  },
  CHECK_AVAILABILITY: {
    taskName: "CHECK_AVAILABILITY",
    displayName: "Check Availability",
    description: "Check available tour time slots for a specific unit",
    category: "scheduling",
    defaultEnabled: true,
    actionRegistryKeys: [],
    disabledMessage: "I'm unable to check tour availability right now. Please contact our leasing office to schedule a visit.",
  },
  BOOK_TOUR: {
    taskName: "BOOK_TOUR",
    displayName: "Book Tours",
    description: "Book tour appointments with a 10-minute soft lock hold",
    category: "scheduling",
    defaultEnabled: true,
    actionRegistryKeys: ["CREATE_SOFT_LOCK"],
    disabledMessage: "I'm not able to book tours directly. Please contact our leasing office or use the scheduling form on the unit page.",
  },
  LOOKUP_BOOKING: {
    taskName: "LOOKUP_BOOKING",
    displayName: "Lookup Booking",
    description: "Look up an existing tour booking by prospect phone number or email",
    category: "management",
    defaultEnabled: true,
    actionRegistryKeys: [],
    disabledMessage: "I'm not able to look up bookings right now. Please contact our leasing office for help with your existing appointment.",
  },
  CANCEL_TOUR: {
    taskName: "CANCEL_TOUR",
    displayName: "Cancel Tours",
    description: "Cancel an existing tour booking and release the time slot",
    category: "scheduling",
    defaultEnabled: true,
    actionRegistryKeys: [],
    disabledMessage: "I'm not able to cancel tours directly. Please contact our leasing office to cancel your appointment.",
  },
  GET_PORTFOLIO_SUMMARY: {
    taskName: "GET_PORTFOLIO_SUMMARY",
    displayName: "Portfolio Summary",
    description: "Answer general questions about the portfolio: cities, property counts, rent ranges, vacancy stats, and bedroom breakdowns",
    category: "info",
    defaultEnabled: true,
    actionRegistryKeys: [],
    disabledMessage: "I'm not able to provide portfolio overview information right now. Please browse our listings on the website.",
  },
};

const TOOL_TO_TASK_MAP: Record<string, string> = {
  searchProperties: "SEARCH_PROPERTIES",
  getUnitDetails: "GET_UNIT_DETAILS",
  checkAvailability: "CHECK_AVAILABILITY",
  bookTour: "BOOK_TOUR",
  lookupBooking: "LOOKUP_BOOKING",
  cancelTour: "CANCEL_TOUR",
  getPortfolioSummary: "GET_PORTFOLIO_SUMMARY",
};

export function getTaskForTool(toolName: string): AITaskDefinition | undefined {
  const taskName = TOOL_TO_TASK_MAP[toolName];
  return taskName ? aiTaskRegistry[taskName] : undefined;
}

export function getAllTasks(): AITaskDefinition[] {
  return Object.values(aiTaskRegistry);
}

export function getTaskByName(taskName: string): AITaskDefinition | undefined {
  return aiTaskRegistry[taskName];
}
