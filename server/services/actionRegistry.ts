export type AgentRole = "ADMIN" | "MANAGER" | "AGENT";
export type ActorType = "AI" | "HUMAN";
export type ConversationState = "INQUIRY" | "QUALIFYING" | "OFFERING" | "SOFT_LOCKED" | "CONFIRMING" | "SYNCED" | "CANCELLED" | "EXPIRED";

export interface ActionDefinition {
  name: string;
  description: string;
  allowedActors: ActorType[];
  allowedFromStates: ConversationState[] | "*";
  allowedToStates?: ConversationState[];
  requiredHumanRoles?: AgentRole[];
  requiresApproval?: boolean;
  maxPerHour?: number;
}

export const actionRegistry: Record<string, ActionDefinition> = {
  SEND_MESSAGE: {
    name: "SEND_MESSAGE",
    description: "Send a message to the prospect",
    allowedActors: ["AI", "HUMAN"],
    allowedFromStates: "*",
    requiredHumanRoles: ["ADMIN", "MANAGER", "AGENT"],
    maxPerHour: 50,
  },

  QUALIFY_LEAD: {
    name: "QUALIFY_LEAD",
    description: "Move lead from inquiry to qualifying state",
    allowedActors: ["AI", "HUMAN"],
    allowedFromStates: ["INQUIRY"],
    allowedToStates: ["QUALIFYING"],
    requiredHumanRoles: ["ADMIN", "MANAGER", "AGENT"],
  },

  OFFER_UNITS: {
    name: "OFFER_UNITS",
    description: "Transition to offering state and present available units",
    allowedActors: ["AI", "HUMAN"],
    allowedFromStates: ["QUALIFYING"],
    allowedToStates: ["OFFERING"],
    requiredHumanRoles: ["ADMIN", "MANAGER", "AGENT"],
  },

  CREATE_SOFT_LOCK: {
    name: "CREATE_SOFT_LOCK",
    description: "Create a temporary hold on a time slot",
    allowedActors: ["AI", "HUMAN"],
    allowedFromStates: ["OFFERING"],
    allowedToStates: ["SOFT_LOCKED"],
    requiredHumanRoles: ["ADMIN", "MANAGER", "AGENT"],
    maxPerHour: 20,
  },

  CONFIRM_BOOKING: {
    name: "CONFIRM_BOOKING",
    description: "Convert soft lock to confirmed booking",
    allowedActors: ["AI", "HUMAN"],
    allowedFromStates: ["SOFT_LOCKED"],
    allowedToStates: ["CONFIRMING"],
    requiredHumanRoles: ["ADMIN", "MANAGER", "AGENT"],
  },

  SYNC_TO_PMS: {
    name: "SYNC_TO_PMS",
    description: "Write booking to PMS system",
    allowedActors: ["AI"],
    allowedFromStates: ["CONFIRMING"],
    allowedToStates: ["SYNCED"],
  },

  CANCEL_CONVERSATION: {
    name: "CANCEL_CONVERSATION",
    description: "Cancel the conversation/booking",
    allowedActors: ["AI", "HUMAN"],
    allowedFromStates: ["INQUIRY", "QUALIFYING", "OFFERING", "SOFT_LOCKED", "CONFIRMING"],
    allowedToStates: ["CANCELLED"],
    requiredHumanRoles: ["ADMIN", "MANAGER", "AGENT"],
  },

  HANDOFF_TO_HUMAN: {
    name: "HANDOFF_TO_HUMAN",
    description: "AI requests human agent takeover",
    allowedActors: ["AI"],
    allowedFromStates: "*",
  },

  ESCALATE_TO_MANAGER: {
    name: "ESCALATE_TO_MANAGER",
    description: "Escalate conversation to manager",
    allowedActors: ["HUMAN"],
    allowedFromStates: "*",
    requiredHumanRoles: ["ADMIN", "MANAGER", "AGENT"],
  },

  VIEW_CONVERSATION: {
    name: "VIEW_CONVERSATION",
    description: "View conversation details",
    allowedActors: ["HUMAN"],
    allowedFromStates: "*",
    requiredHumanRoles: ["ADMIN", "MANAGER", "AGENT"],
  },

  EDIT_PROPERTY: {
    name: "EDIT_PROPERTY",
    description: "Modify property settings",
    allowedActors: ["HUMAN"],
    allowedFromStates: "*",
    requiredHumanRoles: ["ADMIN", "MANAGER"],
  },

  EDIT_UNIT: {
    name: "EDIT_UNIT",
    description: "Modify unit settings",
    allowedActors: ["HUMAN"],
    allowedFromStates: "*",
    requiredHumanRoles: ["ADMIN", "MANAGER"],
  },

  MANAGE_AGENTS: {
    name: "MANAGE_AGENTS",
    description: "Create, update, or delete agent accounts",
    allowedActors: ["HUMAN"],
    allowedFromStates: "*",
    requiredHumanRoles: ["ADMIN"],
  },

  VIEW_AUDIT_LOG: {
    name: "VIEW_AUDIT_LOG",
    description: "View system audit logs",
    allowedActors: ["HUMAN"],
    allowedFromStates: "*",
    requiredHumanRoles: ["ADMIN", "MANAGER"],
  },

  CONFIGURE_AI: {
    name: "CONFIGURE_AI",
    description: "Modify AI behavior settings",
    allowedActors: ["HUMAN"],
    allowedFromStates: "*",
    requiredHumanRoles: ["ADMIN"],
  },
};

export function getAction(actionName: string): ActionDefinition | undefined {
  return actionRegistry[actionName];
}

export function getAllActions(): ActionDefinition[] {
  return Object.values(actionRegistry);
}

export function getActionsForRole(role: AgentRole): ActionDefinition[] {
  return getAllActions().filter(action => {
    if (!action.requiredHumanRoles) return false;
    return action.requiredHumanRoles.includes(role);
  });
}

export function getAIAllowedActions(): ActionDefinition[] {
  return getAllActions().filter(action => action.allowedActors.includes("AI"));
}
