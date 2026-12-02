import mongoose from "mongoose";

const complaintSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    posts: [{
      url: { type: String, required: true },
      account: { type: String, default: "" },
      timestamps: { type: String, default: "" },
      status: { type: String, enum: ["Draft", "Submitted", "Removed", "Rejected"], default: "Draft" },
      reference: { type: String, default: "" },
    }],
    scan: {
      type: new mongoose.Schema({
        kind: { type: String, enum: ["image", "video"] },
        status: String,
        score: Number,
        framesScanned: Number,
        framesSampled: Number,
        credentialDeclaration: String,
      }, { _id: false }),
      default: undefined,
    },
    ncrpAcknowledgement: { type: String, default: "" },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    complaintType: {
      type: String,
      trim: true,
      default: "Fake News / Defamation",
    },
    platform: {
      type: String,
      trim: true,
      default: "Unknown",
    },
    severity: {
      type: String,
      trim: true,
      default: "Medium",
    },
    priority: {
      type: String,
      trim: true,
      default: "Standard",
    },
    emotionalRisk: {
      type: String,
      trim: true,
      default: "Low",
    },
    aiComplaint: {
      title: { type: String, trim: true, default: "" },
      body: { type: String, trim: true, default: "" },
      severity: { type: String, trim: true, default: "Medium" },
    },
    recommendations: [
      {
        type: String,
        trim: true,
      },
    ],
    evidence: [
      {
        sourceType: { type: String, trim: true, default: "file" },
        fileType: { type: String, trim: true, default: "" },
        fileName: { type: String, trim: true, default: "" },
        fileUrl: { type: String, trim: true, default: "" },
        link: { type: String, trim: true, default: "" },
        platform: { type: String, trim: true, default: "" },
        timestamp: { type: String, trim: true, default: "" },
        description: { type: String, trim: true, default: "" },
      },
    ],
  },
  {
    timestamps: true,
  },
);

export default mongoose.model("Complaint", complaintSchema);
