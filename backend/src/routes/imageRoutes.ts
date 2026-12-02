import express from "express";
import multer from "multer";
import os from "node:os";
import crypto from "node:crypto";
import { checkImage, getImageGuidance } from "../controllers/imageController.js";

const router = express.Router();
const upload = multer({ storage: multer.diskStorage({ destination: os.tmpdir(),
  filename: (req, file, cb) => cb(null, crypto.randomUUID() + (file.mimetype === "image/png" ? ".png" : ".jpg")),
}), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
router.post("/image-check", upload.single("image"), checkImage);
router.post("/image-guidance", getImageGuidance);
export default router;
