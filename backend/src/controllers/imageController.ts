import type { Request, Response, NextFunction } from "express";
import { unlink } from "node:fs/promises";
import { validateUploadedMedia } from "../services/mediaStorageService.js";
import { verifyMedia } from "../services/mediaVerification.js";

export async function checkImage(req: Request, res: Response, next: NextFunction) {
  const file = req.file;
  if (!file) {
    res.status(400).json({ message: "Image file is required." });
    return;
  }

  try {
    if (file.mimetype !== "image/jpeg" && file.mimetype !== "image/png") {
      res.status(415).json({ message: "Upload JPEG or PNG." });
      return;
    }
    await validateUploadedMedia(file);
    res.json(await verifyMedia(file, "image", req.body.externalScan === "true"));
  } catch (error) {
    next(error);
  } finally {
    await unlink(file.path).catch(() => {});
  }
}
