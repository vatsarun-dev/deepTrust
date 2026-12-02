import type { Request, Response, NextFunction } from "express";
import { readToken } from "../services/signedToken.js";

export function requireCaseSession(req: Request, res: Response, next: NextFunction) {
  res.set("Cache-Control", "no-store");
  try {
    const userId = readToken("session", req.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1]);
    if (typeof userId !== "string" || !/^[a-f0-9]{24}$/i.test(userId)) {
      res.status(401).json({ message: "Sign in to access your private cases." });
      return;
    }
    res.locals.ownerId = userId;
    next();
  } catch (error) {
    next(error);
  }
}
