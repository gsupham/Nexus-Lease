import type { Response } from "express";
import { ZodError, type ZodSchema } from "zod";

export interface ApiResponse<T> {
  data?: T;
  error?: string;
  errors?: Array<{ field: string; message: string }>;
}

export function sendSuccess<T>(res: Response, data: T, status = 200): void {
  res.status(status).json(data);
}

export function sendError(res: Response, message: string, status = 400): void {
  res.status(status).json({ error: message });
}

export function sendNotFound(res: Response, resource = "Resource"): void {
  res.status(404).json({ error: `${resource} not found` });
}

export function sendValidationError(res: Response, errors: Array<{ field: string; message: string }>): void {
  res.status(400).json({ error: "Validation failed", errors });
}

export function sendServerError(res: Response, error: unknown): void {
  const message = error instanceof Error ? error.message : "Internal server error";
  console.error("[API Error]", error);
  res.status(500).json({ error: message });
}

export function validateBody<T>(schema: ZodSchema<T>, body: unknown): { success: true; data: T } | { success: false; errors: Array<{ field: string; message: string }> } {
  try {
    const data = schema.parse(body);
    return { success: true, data };
  } catch (error) {
    if (error instanceof ZodError) {
      const errors = error.errors.map(e => ({
        field: e.path.join("."),
        message: e.message,
      }));
      return { success: false, errors };
    }
    return { success: false, errors: [{ field: "body", message: "Invalid request body" }] };
  }
}

export function asyncHandler(fn: (req: any, res: Response) => Promise<void>) {
  return (req: any, res: Response) => {
    fn(req, res).catch(error => sendServerError(res, error));
  };
}

export function formatZodErrors(errors: Array<{ path: (string | number)[]; message: string }>): Array<{ field: string; message: string }> {
  return errors.map(e => ({
    field: e.path.join("."),
    message: e.message,
  }));
}
