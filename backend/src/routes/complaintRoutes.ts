import { backendRoot } from "../config/paths.js";
import express from "express";
import fs from "fs";
import multer from "multer";
import path from "path";
import {
  submitComplaint,
  generateComplaintDraft,
  downloadComplaintPdf,
} from "../controllers/complaintController.js";

const router = express.Router();
const complaintUploadDir = path.join(backendRoot, "src", "uploads", "complaints");
fs.mkdirSync(complaintUploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, complaintUploadDir);
  },
  filename(req, file, cb) {
    const safeName = String(file.originalname || "evidence").replace(/\s+/g, "-").toLowerCase();
    cb(null, `${Date.now()}-${safeName}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024, files: 8 },
});

router.post("/generate", generateComplaintDraft);
router.post("/", upload.array("evidenceFiles", 8), submitComplaint);
router.get("/:id/pdf", downloadComplaintPdf);

export default router;
