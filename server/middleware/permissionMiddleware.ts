import type { Request, Response, NextFunction } from "express";
import { checkPermission, type PermissionContext } from "../services/permissionService";
import type { AgentRole } from "../services/actionRegistry";

declare global {
  namespace Express {
    interface Request {
      userRole?: AgentRole;
      userId?: string;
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

    const result = await checkPermission(actionName, context);

    if (!result.permitted) {
      return res.status(403).json({ 
        error: "Permission denied",
        message: result.reason || "You don't have permission to perform this action"
      });
    }

    next();
  };
}

export function attachUserContext(req: Request, res: Response, next: NextFunction) {
  const userId = req.headers["x-user-id"] as string;
  const userRole = req.headers["x-user-role"] as AgentRole;

  if (userId) {
    req.userId = userId;
  }
  if (userRole && ["ADMIN", "MANAGER", "AGENT"].includes(userRole)) {
    req.userRole = userRole;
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
