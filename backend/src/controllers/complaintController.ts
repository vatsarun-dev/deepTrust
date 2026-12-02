import type { Request, Response, NextFunction } from "express";
import Complaint from "../models/Complaint.js";
import User from "../models/User.js";
import { isDatabaseReady } from "../config/db.js";
import { readToken } from "../services/signedToken.js";
import { buildSimplePdfBuffer, flattenLines } from "../services/complaintPdf.js";

const statuses = ["Draft", "Submitted", "Removed", "Rejected"];
const scanLimits = "A detector estimate is supporting context. It cannot establish who posted the content, consent, or whether a crime occurred.";

function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}

function field(value: unknown, max: number) {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.trim().length > max) fail(400, "One or more fields are invalid or too long.");
  return value.trim();
}

function postFields(body: Request["body"]) {
  const input = field(body?.url, 2048);
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return fail(400, "Enter a valid post URL beginning with http:// or https://.");
  }
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    fail(400, "Enter a public web post URL without embedded credentials.");
  }
  return { url: url.href, account: field(body?.account, 200), timestamps: field(body?.timestamps, 250) };
}

function ownedCase(req: Request, res: Response) {
  if (!/^[a-f0-9]{24}$/i.test(String(req.params.id))) fail(404, "Case not found.");
  return { _id: req.params.id, ownerId: res.locals.ownerId };
}

function presentCase(record) {
  return {
    id: String(record._id),
    name: record.name,
    email: record.email,
    description: record.description,
    posts: record.posts.map(post => ({
      id: String(post._id), url: post.url, account: post.account,
      timestamps: post.timestamps, status: post.status, reference: post.reference,
    })),
    scan: record.scan,
    ncrpAcknowledgement: record.ncrpAcknowledgement,
    updatedAt: record.updatedAt,
  };
}

export function caseDatabase(req: Request, res: Response, next: NextFunction) {
  if (!isDatabaseReady()) {
    res.status(503).json({ message: "Private case storage is temporarily unavailable." });
    return;
  }
  next();
}

export async function listCases(req: Request, res: Response, next: NextFunction) {
  try {
    const records = await Complaint.find({ ownerId: res.locals.ownerId }).sort({ updatedAt: -1 })
      .select("description posts.url updatedAt");
    res.json({ cases: records.map(record => ({
      id: String(record._id), label: record.posts[0]?.url || record.description.slice(0, 100), updatedAt: record.updatedAt,
    })) });
  } catch (error) {
    next(error);
  }
}

export async function createCase(req: Request, res: Response, next: NextFunction) {
  try {
    const description = field(req.body?.description, 3000);
    if (!description) fail(400, "Describe what happened.");
    const scan = readToken("scan", req.body?.scanToken);
    if (req.body?.scanToken && !scan) fail(400, "This scan reference is invalid or expired. Run a new scan or save the case without it.");
    const posts = field(req.body?.url, 2048) ? [postFields(req.body)] : [];
    if (!posts.length && !scan) fail(400, "Provide a post URL or start from a completed media check.");
    const owner = await User.findById(res.locals.ownerId).select("name email");
    if (!owner) fail(401, "Sign in again to create a case.");

    const record = await Complaint.create({
      ownerId: owner._id, name: owner.name, email: owner.email,
      description, posts, scan: scan || undefined, complaintType: "Image, video or likeness misuse",
    });
    res.status(201).json(presentCase(record));
  } catch (error) {
    next(error);
  }
}

export async function getCase(req: Request, res: Response, next: NextFunction) {
  try {
    const record = await Complaint.findOne(ownedCase(req, res));
    if (!record) fail(404, "Case not found.");
    res.json(presentCase(record));
  } catch (error) {
    next(error);
  }
}

export async function updateCase(req: Request, res: Response, next: NextFunction) {
  try {
    const filter = ownedCase(req, res);
    const description = field(req.body?.description, 3000);
    if (!description) fail(400, "Describe what happened.");
    const record = await Complaint.findOneAndUpdate(filter, { $set: { description } }, { new: true });
    if (!record) fail(404, "Case not found.");
    res.json(presentCase(record));
  } catch (error) {
    next(error);
  }
}

export async function addCasePost(req: Request, res: Response, next: NextFunction) {
  try {
    const filter = ownedCase(req, res);
    const post = postFields(req.body);
    const record = await Complaint.findOneAndUpdate(
      { ...filter, "posts.url": { $ne: post.url }, "posts.39": { $exists: false } },
      { $push: { posts: post } },
      { new: true, runValidators: true },
    );
    if (!record) {
      if (!(await Complaint.exists(filter))) fail(404, "Case not found.");
      fail(409, "This URL is already on the case or the case has reached 40 posts.");
    }
    res.json(presentCase(record));
  } catch (error) {
    next(error);
  }
}

export async function updateCasePost(req: Request, res: Response, next: NextFunction) {
  try {
    const filter = ownedCase(req, res);
    if (!/^[a-f0-9]{24}$/i.test(String(req.params.postId))) fail(404, "Post not found.");
    const status = field(req.body?.status, 12);
    const currentStatus = field(req.body?.currentStatus, 12);
    if (!statuses.includes(status) || !statuses.includes(currentStatus)) fail(400, "Choose a valid status.");
    if (status !== currentStatus && req.body?.confirmed !== true) fail(400, "Confirm the status change.");
    const record = await Complaint.findOneAndUpdate(
      { ...filter, posts: { $elemMatch: { _id: req.params.postId, status: currentStatus } } },
      { $set: {
        "posts.$.status": status,
        "posts.$.reference": field(req.body?.reference, 250),
        "posts.$.account": field(req.body?.account, 200),
        "posts.$.timestamps": field(req.body?.timestamps, 250),
      } },
      { new: true, runValidators: true },
    );
    if (!record) {
      if (!(await Complaint.exists({ ...filter, "posts._id": req.params.postId }))) fail(404, "Post not found.");
      fail(409, "This post changed. Reopen the case and try again.");
    }
    res.json(presentCase(record));
  } catch (error) {
    next(error);
  }
}

export async function saveNcrpAcknowledgement(req: Request, res: Response, next: NextFunction) {
  try {
    const filter = ownedCase(req, res);
    const ncrpAcknowledgement = field(req.body?.acknowledgement, 120);
    if (!ncrpAcknowledgement || req.body?.filedOnPortal !== true) {
      fail(400, "Confirm you filed on NCRP and enter the acknowledgement issued by the portal.");
    }
    const record = await Complaint.findOneAndUpdate(filter, { $set: { ncrpAcknowledgement } }, { new: true });
    if (!record) fail(404, "Case not found.");
    res.json(presentCase(record));
  } catch (error) {
    next(error);
  }
}

export async function downloadComplaintPdf(req: Request, res: Response, next: NextFunction) {
  try {
    const record = await Complaint.findOne(ownedCase(req, res));
    if (!record) fail(404, "Case not found.");
    const scan = record.scan;
    const lines = [
      "DeepTrust - Private misuse report",
      "Prepared for review. This PDF does not file a complaint.",
      "", ...flattenLines(`Name: ${record.name}`), ...flattenLines(`Email: ${record.email}`), "",
      "Incident", ...flattenLines(record.description), "",
      "Post evidence",
      ...record.posts.flatMap((post, index) => [
        ...flattenLines(`${index === 0 ? "Original" : "Repost"}: ${post.url}`),
        ...flattenLines([post.account, post.timestamps, post.status, post.reference].filter(Boolean).join(" | ")),
      ]),
      "", "Scan evidence",
      ...(scan ? [
        ...flattenLines(`${scan.kind} | Scan status: ${scan.status}`),
        ...(typeof scan.score === "number" ? [`Estimated AI score: ${(scan.score * 100).toFixed(2)}%`] : []),
        ...(scan.framesSampled ? [`Sampled video frames scored: ${scan.framesScanned ?? 0}/${scan.framesSampled}`] : []),
        ...(scan.credentialDeclaration ? [`Content Credentials: ${scan.credentialDeclaration}`] : []),
        ...flattenLines(scanLimits),
      ] : ["No scan attached."]),
      "", ...(record.ncrpAcknowledgement
        ? flattenLines(`NCRP acknowledgement entered by user: ${record.ncrpAcknowledgement}`)
        : ["No NCRP acknowledgement recorded."]),
    ];
    res.attachment("deeptrust-private-case.pdf").type("application/pdf").send(buildSimplePdfBuffer(lines));
  } catch (error) {
    next(error);
  }
}
