import express from "express";
import multer from "multer";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { analyzeContent } from "../controllers/analysisController.js";
import { IMAGE_MIMES, VIDEO_MIMES } from "../services/mediaStorageService.js";

const router = express.Router();
const temporaryDirectory = path.join(os.tmpdir(), "deeptrust-analysis");
fs.mkdirSync(temporaryDirectory, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: temporaryDirectory,
    filename(req, file, callback) {
      const extension = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
        "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov" }[file.mimetype];
      callback(null, `${crypto.randomUUID()}${extension}`);
    },
  }),
  limits: { fields: 4, fieldSize: 8192, parts: 6, fileSize: 100 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    const mimetype = String(file.mimetype || "").toLowerCase();
    if (IMAGE_MIMES.has(mimetype) || VIDEO_MIMES.has(mimetype)) return callback(null, true);
    return callback(Object.assign(new Error("Unsupported media type."), { status: 415 }));
  },
});

router.post("/", upload.fields([{ name: "media", maxCount: 1 }, { name: "image", maxCount: 1 }]), analyzeContent);

export default router;
