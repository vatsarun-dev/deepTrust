import express from "express";
import multer from "multer";
import {
  getTrendingFakes,
  imageTrace,
  generateDefenseKit,
  reputationCheck,
} from "../controllers/intelligenceController.js";

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
});

router.get("/trending-fakes", getTrendingFakes);
router.post("/image-trace", upload.single("image"), imageTrace);
router.post("/defense-kit", generateDefenseKit);
router.post("/reputation-check", upload.single("image"), reputationCheck);

export default router;
