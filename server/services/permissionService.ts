import { storage } from "../storage";
import { 
  actionRegistry, 
  getAction, 
  type ActionDefinition, 
  type AgentRole, 
  type ActorType, 
  type ConversationState 
} from "./actionRegistry";

export interface PermissionContext {
  actorType: ActorType;
  actorId?: string;
  agentRole?: AgentRole;
  conversationId?: string;
  conversationState?: ConversationState;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}

export interface PermissionResult {
  permitted: boolean;
  reason?: string;
  action: string;
  actorType: ActorType;
}

export async function checkPermission(
  actionName: string, 
  context: PermissionContext
): Promise<PermissionResult> {
  const action = getAction(actionName);
  
  if (!action) {
    return {
      permitted: false,
      reason: `Unknown action: ${actionName}`,
      action: actionName,
      actorType: context.actorType,
    };
  }

  if (!action.allowedActors.includes(context.actorType)) {
    return {
      permitted: false,
      reason: `Action ${actionName} not allowed for ${context.actorType} actors`,
      action: actionName,
      actorType: context.actorType,
    };
  }

  if (context.actorType === "HUMAN") {
    const roleCheck = checkHumanRole(action, context.agentRole);
    if (!roleCheck.permitted) {
      return { ...roleCheck, action: actionName, actorType: context.actorType };
    }
  }

  if (context.conversationState && action.allowedFromStates !== "*") {
    if (!action.allowedFromStates.includes(context.conversationState)) {
      return {
        permitted: false,
        reason: `Action ${actionName} not allowed from state ${context.conversationState}. Allowed states: ${action.allowedFromStates.join(", ")}`,
        action: actionName,
        actorType: context.actorType,
      };
    }
  }

  if (action.maxPerHour && context.actorType === "AI") {
    const rateLimitCheck = await checkRateLimit(actionName, context.actorId, action.maxPerHour);
    if (!rateLimitCheck.permitted) {
      return { ...rateLimitCheck, action: actionName, actorType: context.actorType };
    }
  }

  return {
    permitted: true,
    action: actionName,
    actorType: context.actorType,
  };
}

function checkHumanRole(action: ActionDefinition, role?: AgentRole): Omit<PermissionResult, "action" | "actorType"> {
  if (!action.requiredHumanRoles || action.requiredHumanRoles.length === 0) {
    return { permitted: true };
  }

  if (!role) {
    return {
      permitted: false,
      reason: "User role is required for this action",
    };
  }

  if (!action.requiredHumanRoles.includes(role)) {
    return {
      permitted: false,
      reason: `Role ${role} not authorized. Required: ${action.requiredHumanRoles.join(" or ")}`,
    };
  }

  return { permitted: true };
}

async function checkRateLimit(
  actionName: string, 
  actorId: string | undefined, 
  maxPerHour: number
): Promise<Omit<PermissionResult, "action" | "actorType">> {
  if (!actorId) {
    return { permitted: true };
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentActions = await storage.getActionLogCount(actionName, actorId, oneHourAgo);

  if (recentActions >= maxPerHour) {
    return {
      permitted: false,
      reason: `Rate limit exceeded: ${maxPerHour} ${actionName} actions per hour`,
    };
  }

  return { permitted: true };
}

export interface ExecutionOptions {
  newState?: ConversationState;
}

export async function executeWithPermission<T>(
  actionName: string,
  context: PermissionContext,
  executor: () => Promise<T>,
  options?: ExecutionOptions
): Promise<{ result?: T; permissionResult: PermissionResult }> {
  const permissionResult = await checkPermission(actionName, context);

  await storage.createActionLog({
    action: actionName,
    actorType: context.actorType,
    actorId: context.actorId,
    conversationId: context.conversationId,
    targetType: context.targetType,
    targetId: context.targetId,
    previousState: context.conversationState,
    newState: options?.newState,
    permitted: permissionResult.permitted ? "true" : "false",
    reason: permissionResult.reason,
    metadata: context.metadata,
  });

  if (!permissionResult.permitted) {
    return { permissionResult };
  }

  const result = await executor();
  return { result, permissionResult };
}

export function getPermittedActionsForAI(conversationState: ConversationState): string[] {
  return Object.entries(actionRegistry)
    .filter(([_, action]) => {
      if (!action.allowedActors.includes("AI")) return false;
      if (action.allowedFromStates === "*") return true;
      return action.allowedFromStates.includes(conversationState);
    })
    .map(([name]) => name);
}

export async function checkAIToolEnabled(tenantId: string, taskName: string): Promise<{ enabled: boolean; disabledMessage?: string }> {
  const { getTaskByName } = await import("./aiTaskRegistry");
  const task = getTaskByName(taskName);
  if (!task) {
    return { enabled: false, disabledMessage: "Unknown AI task." };
  }

  const tenantSettings = await storage.getTenantSettings(tenantId);
  const customDisabledMsg = tenantSettings.aiToolDisabledMessages?.[taskName];
  const disabledMessage = customDisabledMsg || task.disabledMessage;

  const permission = await storage.getAIToolPermission(tenantId, taskName);
  if (permission) {
    const enabled = permission.enabled === "true";
    return { enabled, disabledMessage: enabled ? undefined : disabledMessage };
  }

  return { enabled: task.defaultEnabled, disabledMessage: task.defaultEnabled ? undefined : disabledMessage };
}

export function getPermittedActionsForRole(role: AgentRole): string[] {
  return Object.entries(actionRegistry)
    .filter(([_, action]) => {
      if (!action.allowedActors.includes("HUMAN")) return false;
      if (!action.requiredHumanRoles) return true;
      return action.requiredHumanRoles.includes(role);
    })
    .map(([name]) => name);
}
