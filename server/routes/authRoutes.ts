import { Router, Request, Response, NextFunction } from "express";
import passport from "passport";
import { requireAuth } from "../services/authService";
import { sendSuccess, sendError } from "../lib/apiHelpers";

const router = Router();

router.post("/login", (req: Request, res: Response, next: NextFunction) => {
  passport.authenticate("local", (err: Error | null, user: Express.User | false, info: { message: string } | undefined) => {
    if (err) {
      return sendError(res, "Authentication failed", 500);
    }
    if (!user) {
      return sendError(res, info?.message || "Invalid credentials", 401);
    }
    req.logIn(user, (loginErr: Error | null) => {
      if (loginErr) {
        return sendError(res, "Login failed", 500);
      }
      return sendSuccess(res, {
        id: user.id,
        tenantId: user.tenantId,
        email: user.email,
        name: user.name,
        role: user.role,
      });
    });
  })(req, res, next);
});

router.post("/logout", (req: Request, res: Response) => {
  req.logout((err: Error | null) => {
    if (err) {
      return sendError(res, "Logout failed", 500);
    }
    req.session.destroy((sessionErr: Error | null) => {
      if (sessionErr) {
        return sendError(res, "Session cleanup failed", 500);
      }
      res.clearCookie("connect.sid");
      return sendSuccess(res, { message: "Logged out successfully" });
    });
  });
});

router.get("/me", requireAuth, (req: Request, res: Response) => {
  return sendSuccess(res, {
    id: req.user!.id,
    tenantId: req.user!.tenantId,
    email: req.user!.email,
    name: req.user!.name,
    role: req.user!.role,
  });
});

router.get("/check", (req: Request, res: Response) => {
  if (req.isAuthenticated()) {
    return sendSuccess(res, {
      authenticated: true,
      user: {
        id: req.user!.id,
        tenantId: req.user!.tenantId,
        email: req.user!.email,
        name: req.user!.name,
        role: req.user!.role,
      },
    });
  }
  return sendSuccess(res, { authenticated: false, user: null });
});

export default router;
