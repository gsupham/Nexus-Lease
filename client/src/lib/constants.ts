
export const LEAD_SOURCES = ["SMS", "PHONE", "APARTMENTS_COM", "FACEBOOK", "ZILLOW", "WALK_IN", "OTHER"] as const;
export type LeadSource = typeof LEAD_SOURCES[number];

export const CONVERSATION_STATES = ["INQUIRY", "QUALIFYING", "OFFERING", "SOFT_LOCKED", "CONFIRMING", "SYNCED", "CANCELLED", "EXPIRED"] as const;
export type ConversationState = typeof CONVERSATION_STATES[number];

export const PMS_SYNC_STATUSES = ["NOT_APPLICABLE", "PENDING", "SYNCED", "FAILED"] as const;
export type PmsSyncStatus = typeof PMS_SYNC_STATUSES[number];

export const AVAILABILITY_STATUSES = ["AVAILABLE", "SOFT_LOCK", "BOOKED", "PMS_BLOCKED"] as const;
export type AvailabilityStatus = typeof AVAILABILITY_STATUSES[number];

export const UNIT_STATUSES = ["Vacant", "Occupied", "Notice"] as const;
export type UnitStatus = typeof UNIT_STATUSES[number];

export const SOURCE_LABELS: Record<string, string> = {
  SMS: "SMS",
  PHONE: "Phone",
  APARTMENTS_COM: "Apartments.com",
  FACEBOOK: "Facebook",
  ZILLOW: "Zillow",
  WALK_IN: "Walk-In",
  OTHER: "Other",
};

export const SOURCE_COLORS: Record<string, string> = {
  SMS: "bg-green-500/10 text-green-400 border-green-500/30",
  PHONE: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  APARTMENTS_COM: "bg-purple-500/10 text-purple-400 border-purple-500/30",
  FACEBOOK: "bg-indigo-500/10 text-indigo-400 border-indigo-500/30",
  ZILLOW: "bg-cyan-500/10 text-cyan-400 border-cyan-500/30",
  WALK_IN: "bg-yellow-500/10 text-yellow-400 border-yellow-500/30",
  OTHER: "bg-gray-500/10 text-gray-400 border-gray-500/30",
};

export const STATE_LABELS: Record<string, string> = {
  INQUIRY: "Inquiry",
  QUALIFYING: "Qualifying",
  OFFERING: "Offering",
  SOFT_LOCKED: "Soft Locked",
  CONFIRMING: "Confirming",
  SYNCED: "Synced",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};

export const STATE_COLORS: Record<string, string> = {
  INQUIRY: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  QUALIFYING: "bg-indigo-500/20 text-indigo-400 border-indigo-500/30",
  OFFERING: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  SOFT_LOCKED: "bg-purple-500/20 text-purple-400 border-purple-500/30",
  CONFIRMING: "bg-cyan-500/20 text-cyan-400 border-cyan-500/30",
  SYNCED: "bg-green-500/20 text-green-400 border-green-500/30",
  CANCELLED: "bg-red-500/20 text-red-400 border-red-500/30",
  EXPIRED: "bg-gray-500/20 text-gray-400 border-gray-500/30",
};

export const PMS_SYNC_LABELS: Record<PmsSyncStatus, string> = {
  NOT_APPLICABLE: "N/A",
  PENDING: "Pending",
  SYNCED: "Synced",
  FAILED: "Failed",
};

export const PMS_SYNC_COLORS: Record<PmsSyncStatus, string> = {
  NOT_APPLICABLE: "bg-gray-500/10 text-gray-400 border-gray-500/30",
  PENDING: "bg-yellow-500/10 text-yellow-400 border-yellow-500/30",
  SYNCED: "bg-green-500/10 text-green-400 border-green-500/30",
  FAILED: "bg-red-500/10 text-red-400 border-red-500/30",
};

export const UNIT_STATUS_COLORS: Record<UnitStatus, string> = {
  Vacant: "bg-green-500/10 text-green-400 border-green-500/30",
  Occupied: "bg-gray-500/10 text-gray-400 border-gray-500/30",
  Notice: "bg-yellow-500/10 text-yellow-400 border-yellow-500/30",
};

export const AVAILABILITY_STATUS_COLORS: Record<AvailabilityStatus, string> = {
  AVAILABLE: "bg-green-500/10 text-green-400 border-green-500/30",
  SOFT_LOCK: "bg-purple-500/10 text-purple-400 border-purple-500/30",
  BOOKED: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  PMS_BLOCKED: "bg-red-500/10 text-red-400 border-red-500/30",
};

export const DISPOSITIONS = ["NO_AVAILABILITY", "DECLINED", "NO_RESPONSE", "BOOKED"] as const;
export type Disposition = typeof DISPOSITIONS[number];

export const DISPOSITION_LABELS: Record<string, string> = {
  NO_AVAILABILITY: "No Availability",
  DECLINED: "Declined",
  NO_RESPONSE: "No Response",
  BOOKED: "Booked",
};

export const DISPOSITION_COLORS: Record<string, string> = {
  NO_AVAILABILITY: "bg-orange-500/20 text-orange-400 border-orange-500/30",
  DECLINED: "bg-red-500/20 text-red-400 border-red-500/30",
  NO_RESPONSE: "bg-gray-500/20 text-gray-400 border-gray-500/30",
  BOOKED: "bg-green-500/20 text-green-400 border-green-500/30",
};
