import { backendRoot } from "./src/config/paths.js";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dns from "dns";
dns.setDefaultResultOrder("ipv4first");
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import connectDB from "./src/config/db.js";
import { getDatabaseStatus } from "./src/config/db.js";
import analysisRoutes from "./src/routes/analysisRoutes.js";
import complaintRoutes from "./src/routes/complaintRoutes.js";
import authRoutes from "./src/routes/authRoutes.js";
import imageRoutes from "./src/routes/imageRoutes.js";
import intelligenceRoutes from "./src/routes/intelligenceRoutes.js";
import { notFound, errorHandler } from "./src/middleware/errorMiddleware.js";

dotenv.config({ path: path.join(backendRoot, ".env") });
connectDB();

const app = express();
const PORT = Number(process.env.PORT || 5000);

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(path.join(backendRoot, "src", "uploads")));

app.get("/api/health", (req, res) => {
  const database = getDatabaseStatus();
  res.status(200).json({
    success: true,
    message: "DeepTrust backend is running",
    database,
  });
});

app.use("/api/analyze", analysisRoutes);
app.use("/api/check", analysisRoutes);
app.use("/api/complaint", complaintRoutes);
app.use("/api/auth", authRoutes);
app.use("/api", imageRoutes);
app.use("/api", intelligenceRoutes);

app.use(notFound);
app.use(errorHandler);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  app.listen(PORT, () => {
    console.log(`DeepTrust backend listening on port ${PORT}`);
  });
}

export default app;
