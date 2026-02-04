import { Request, Response, NextFunction } from "express";
import { sendError } from "../lib/apiHelpers";

export interface TenantContext {
  tenantId: string;
  userId: string;
  userRole: string;
}

declare global {
  namespace Express {
    interface Request {
      tenant?: TenantContext;
    }
  }
}

export const requireTenant = (req: Request, res: Response, next: NextFunction) => {
  if (!req.isAuthenticated() || !req.user) {
    return sendError(res, "Authentication required", 401);
  }

  req.tenant = {
    tenantId: req.user.tenantId,
    userId: req.user.id,
    userRole: req.user.role,
  };

  next();
};

export const optionalTenant = (req: Request, res: Response, next: NextFunction) => {
  if (req.isAuthenticated() && req.user) {
    req.tenant = {
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userRole: req.user.role,
    };
  }
  next();
};

export const getTenantId = (req: Request): string => {
  if (!req.tenant) {
    throw new Error("Tenant context not available - route not protected");
  }
  return req.tenant.tenantId;
};
