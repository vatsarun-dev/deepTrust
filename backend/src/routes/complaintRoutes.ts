import express from "express";
import {
  addCasePost, caseDatabase, createCase, downloadComplaintPdf, getCase, listCases,
  saveNcrpAcknowledgement, updateCase, updateCasePost,
} from "../controllers/complaintController.js";
import { requireCaseSession } from "../middleware/caseSession.js";

const router = express.Router();
router.use(requireCaseSession, caseDatabase);
router.get("/", listCases);
router.post("/", createCase);
router.get("/:id", getCase);
router.patch("/:id", updateCase);
router.post("/:id/posts", addCasePost);
router.patch("/:id/posts/:postId", updateCasePost);
router.patch("/:id/ncrp", saveNcrpAcknowledgement);
router.get("/:id/pdf", downloadComplaintPdf);

export default router;
