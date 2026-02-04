import type { Request, Response, NextFunction } from "express";
import { checkPermission, executeWithPermission, type PermissionContext } from "../services/permissionService";
import type { AgentRole } from "../services/actionRegistry";
import { storage } from "../storage";

declare global {
  namespace Express {
    interface Request {
      userRole?: AgentRole;
      userId?: string;
      userEmail?: string;
    }
  }
}

export function requirePermission(actionName: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const userRole = req.userRole;
    const userId = req.userId;

    if (!userRole || !userId) {
      return res.status(401).json({ 
        error: "Authentication required",
        message: "Please log in to access this resource" 
      });
    }

    const context: PermissionContext = {
      actorType: "HUMAN",
      actorId: userId,
      agentRole: userRole,
    };

    const { permissionResult } = await executeWithPermission(
      actionName,
      context,
      async () => {}
    );

    if (!permissionResult.permitted) {
      return res.status(403).json({ 
        error: "Permission denied",
        message: permissionResult.reason || "You don't have permission to perform this action"
      });
    }

    next();
  };
}

export async function attachUserFromSession(req: Request, res: Response, next: NextFunction) {
  const session = (req as any).session as { agentId?: string } | undefined;
  
  if (session?.agentId) {
    try {
      const agent = await storage.getAgentByIdForAuth(session.agentId);
      if (agent) {
        req.userId = agent.id;
        req.userRole = agent.role as AgentRole;
        req.userEmail = agent.email;
      }
    } catch (error) {
      console.error("Error loading agent from session:", error);
    }
  }
  
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.userId || !req.userRole) {
    return res.status(401).json({ 
      error: "Authentication required",
      message: "Please log in to access this resource" 
    });
  }
  next();
}

export function requireRole(...allowedRoles: AgentRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.userRole) {
      return res.status(401).json({ 
        error: "Authentication required" 
      });
    }

    if (!allowedRoles.includes(req.userRole)) {
      return res.status(403).json({ 
        error: "Permission denied",
        message: `This action requires one of these roles: ${allowedRoles.join(", ")}`
      });
    }

    next();
  };
}
