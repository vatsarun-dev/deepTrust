export const postStatuses = ["Draft", "Submitted", "Removed", "Rejected"] as const;
export type PostStatus = typeof postStatuses[number];

export interface ReportPost {
  id: string;
  url: string;
  account: string;
  timestamps: string;
  status: PostStatus;
  reference: string;
}

export interface ReportCase {
  id: string;
  name: string;
  email: string;
  description: string;
  posts: ReportPost[];
  scan?: {
    kind: "image" | "video";
    status: string;
    score?: number;
    framesScanned?: number;
    framesSampled?: number;
    credentialDeclaration?: string;
  };
  ncrpAcknowledgement: string;
}

export const ncrpUrl = "https://cybercrime.gov.in/";
export const youtubePrivacyUrl = "https://support.google.com/youtube/answer/142443";

export function scanSummary(scan: ReportCase["scan"]) {
  if (!scan) return "No media scan attached.";
  const details = [`${scan.kind === "video" ? "Video" : "Image"} scan: ${scan.status.replaceAll("_", " ")}.`];
  if (typeof scan.score === "number") {
    const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 2 }).format(scan.score);
    details.push(`Estimated AI score: ${percent}${scan.kind === "video" ? " across scored sample frames" : ""}.`);
  }
  if (scan.framesSampled) details.push(`Frames scored: ${scan.framesScanned ?? 0} of ${scan.framesSampled} sampled.`);
  if (scan.credentialDeclaration) details.push(`Content Credentials declaration: ${scan.credentialDeclaration.toLowerCase().replaceAll("_", " ")}.`);
  details.push("The scan is supporting context only and does not establish who posted the content, consent, or whether a crime occurred.");
  return details.join(" ");
}

function postDetails(post: ReportPost) {
  return [
    `Post URL: ${post.url}`,
    post.account && `Account or channel shown on the post: ${post.account}`,
    post.timestamps && `Dates or video timestamps: ${post.timestamps}`,
  ].filter(Boolean).join("\n");
}

export function removalRequest(report: ReportCase, post: ReportPost) {
  const host = new URL(post.url).hostname;
  const youtube = host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com");
  const text = [
    youtube ? "YouTube privacy complaint" : `Privacy and likeness removal request to ${host}`,
    `My name is ${report.name}. Please review the use of my image, video or likeness at the URL below under your privacy or impersonation policies and remove it if appropriate.`,
    postDetails(post),
    `What happened and how I can be identified:\n${report.description}`,
    report.scan && `Optional case-level scan evidence (may relate to the original media):\n${scanSummary(report.scan)}`,
  ].filter(Boolean).join("\n\n");
  return { text, youtube };
}

export function ncrpEvidence(report: ReportCase) {
  const posts = report.posts.map((post, index) => [index === 0 ? "Original post" : `Repost ${index}`, postDetails(post)].join("\n"));
  return [...posts, scanSummary(report.scan)].join("\n\n");
}
