import type { Evidence } from "../types";
import { provenanceSummary } from "../../../backend/src/services/credentialFindings";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { gsap } from "gsap";
import { useAppContext } from "../context/AppContext.tsx";
import ExplanationModeSwitcher from "./ExplanationModeSwitcher.tsx";
import ImageGuidance from "./ImageGuidance.tsx";
import { Link } from "react-router-dom";

const API_BASE_URL = import.meta.env.VITE_API_URL || "";
const ANALYSIS_TIMEOUT_MS = 90_000;
const VIDEO_UPLOAD_IDLE_MS = 45_000;
const BROWSER_CREDENTIAL_TIMEOUT_MS = 8_000;
const checkModes = ["News", "Image", "Video"] as const;
type CheckMode = typeof checkModes[number];
const uploadFormats = {
  Image: { accept: "image/jpeg,image/png,image/webp,image/gif", names: "JPG, PNG, WebP, or GIF" },
  Video: { accept: "video/mp4,video/webm,video/quicktime", names: "MP4, WebM, or MOV" },
};

function label(value) {
  return String(value || "n/a").replace(/_/g, " ");
}

const metadataMessages: Record<string, string> = {
  extracted: "ExifTool found the descriptive tags below. Camera and lens tags record equipment labels. Timestamps record dates stored in the file. Software and encoder tags describe tools or formats recorded in the file.",
  no_relevant_metadata: "ExifTool read the file and found no relevant camera, timestamp, software or encoder tags. Basic file details appear below when available.",
  unsupported_media: "ExifTool does not support this media in DeepTrust.",
  extraction_failed: "ExifTool could not extract metadata from the file.",
};

const credentialMessages: Record<string, string> = {
  unsupported_media: "The C2PA verifier does not support this file format.",
  interpreter_missing: "The configured Python interpreter could not be found.",
  package_missing: "The C2PA verifier requires a Python package that is missing.",
  runtime_blocked: "Windows Application Control blocked the C2PA runtime.",
  verification_failed: "The C2PA verifier failed to read or validate the manifest.",
  invalid: "The embedded Content Credential failed validation.",
  untrusted: "The embedded Content Credential could not be linked to a trusted signer.",
  trusted: "The embedded Content Credential passed trust validation.",
};

const scanMessages: Record<string, string> = {
  not_requested: "Optional scan not requested.",
  not_configured: "Missing or placeholder server configuration.",
  credentials_rejected: "Sightengine rejected the server credentials.",
  unsupported_media: "This media is outside Sightengine’s supported formats or limits.",
  timeout: "Sightengine did not respond in time.",
  frame_extraction_timeout: "The server reached its time limit while sampling frames.",
  rate_limit: "Sightengine reached a rate or usage limit.",
  provider_failure: "Sightengine could not complete the scan.",
  frame_extraction_failed: "The server could not extract video frames for the scan.",
  completed: "Scan completed.",
};

function confidenceColor(value) {
  const verdict = String(value || "").toLowerCase();
  if (verdict.includes("true") || verdict.includes("authentic")) return "#34d399";
  if (verdict.includes("false") || verdict.includes("generated")) return "#f87171";
  return "#fcd34d";
}

async function jsonResponse(response) {
  return parseResponse(await response.text());
}

function parseResponse(text: string) {
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function uploadVideo(body: FormData, onStatus: (status: string) => void) {
  return new Promise<{ ok: boolean; status: number; result: ReturnType<typeof parseResponse> }>((resolve, reject) => {
    const request = new XMLHttpRequest();
    let timer: number | undefined;
    const setDeadline = (milliseconds: number, message: string) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        reject(new Error(message));
        request.abort();
      }, milliseconds);
    };
    const waitForUpload = () => setDeadline(VIDEO_UPLOAD_IDLE_MS, "The video upload stalled. Check your connection and try again.");

    request.open("POST", `${API_BASE_URL}/api/analyze`);
    request.upload.onprogress = ({ loaded, total, lengthComputable }) => {
      waitForUpload();
      if (lengthComputable && total > 0) onStatus(`Uploading video… ${Math.floor(loaded / total * 100)}%`);
    };
    request.upload.onload = () => {
      onStatus("Upload complete. Checking your video…");
      setDeadline(ANALYSIS_TIMEOUT_MS, "The server did not finish checking the video in time. Please try again.");
    };
    request.onload = () => resolve({
      ok: request.status >= 200 && request.status < 300,
      status: request.status,
      result: parseResponse(request.responseText),
    });
    request.onerror = () => reject(new Error("The connection to the video verification service was interrupted. Please try again."));
    request.onloadend = () => window.clearTimeout(timer);
    request.send(body);
    waitForUpload();
  });
}

async function readBrowserCredentials(file: File) {
  let timeout: number | undefined;
  try {
    return await Promise.race([
      import("../browserCredentials").then(({ checkBrowserCredentials }) => checkBrowserCredentials(file)),
      new Promise<undefined>((resolve) => {
        timeout = window.setTimeout(resolve, BROWSER_CREDENTIAL_TIMEOUT_MS);
      }),
    ]);
  } finally {
    window.clearTimeout(timeout);
  }
}

function isImage(file) {
  return String(file?.type || "").startsWith("image/");
}

function fileSize(bytes) {
  if (!Number.isFinite(bytes)) return "";
  return `${(bytes / 1024 / 1024).toFixed(bytes > 1024 * 1024 ? 1 : 2)} MB`;
}

function EvidenceList({ items, title }: { items?: Evidence[]; title: string }) {
  if (!items?.length) return null;
  return (
    <div className="space-y-2">
      <p className="text-xs uppercase tracking-[0.24em] text-white/45">{title}</p>
      {items.map((item) => (
        <a
          key={`${item.id}-${item.url}`}
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className="block rounded-[1rem] border border-white/10 bg-black/20 px-4 py-3 text-sm text-white/75 transition hover:bg-white/5"
        >
          <span className="block font-medium text-white">{item.title}</span>
          <span className="mt-1 block text-xs text-white/50">
            {item.id} · {item.sourceName} · {item.publishedAt || "date unavailable"}
          </span>
          {item.text && <span className="mt-2 block text-xs text-white/65">{item.text}</span>}
        </a>
      ))}
    </div>
  );
}

function CheckSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [mode, setMode] = useState<CheckMode | null>(null);
  const [videoInput, setVideoInput] = useState<"upload" | "link">("upload");
  const [localLoading, setLocalLoading] = useState(false);
  const [videoStatus, setVideoStatus] = useState("");
  const [traceLoading, setTraceLoading] = useState(false);
  const [defenseLoading, setDefenseLoading] = useState(false);
  const [apiError, setApiError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [lastMediaFile, setLastMediaFile] = useState<File | null>(null);
  const [externalScan, setExternalScan] = useState(false);
  const [imageTraceResult, setImageTraceResult] = useState<{ note: string; similarResults: { url: string; title?: string }[] } | null>(null);
  const {
    analysisResult,
    setAnalysisResult,
    defenseKit,
    setDefenseKit,
    explanationMode,
    setExplanationMode,
    setLoading,
  } = useAppContext();
  const { register, handleSubmit, watch, reset, formState: { errors } } = useForm<{ text: string; media: FileList; videoUrl: string }>({ shouldUnregister: true });
  const mediaFiles = watch("media");
  const checkingLink = mode === "Video" && videoInput === "link";
  const formats = mode && mode !== "News" && !checkingLink ? uploadFormats[mode] : null;
  const mediaRegistration = formats ? register("media", {
    validate: (files) => {
      if (!files?.length) return `Choose a ${mode?.toLowerCase()} to check.`;
      if (!formats.accept.split(",").includes(files[0].type)) return `Choose a supported file (${formats.names}).`;
      if (files[0].size > 100 * 1024 * 1024) return "Choose a file up to 100 MB.";
      return true;
    },
  }) : null;

  useEffect(() => {
    const context = gsap.context(() => {
      gsap.fromTo(
        sectionRef.current?.querySelectorAll(".check-fade") ?? [],
        { y: 24, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          stagger: 0.12,
          ease: "power3.out",
          scrollTrigger: { trigger: sectionRef.current, start: "top 78%" },
        },
      );
    }, sectionRef);
    return () => context.revert();
  }, []);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const setPreview = (file?: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setLastMediaFile(file || null);
    setPreviewUrl(file ? URL.createObjectURL(file) : "");
  };

  const selectMode = (nextMode: CheckMode) => {
    if (mode === nextMode) return;
    reset();
    setPreview(null);
    setExternalScan(false);
    setApiError("");
    setAnalysisResult(null);
    setImageTraceResult(null);
    setDefenseKit(null);
    setVideoInput("upload");
    setMode(nextMode);
  };

  const onSubmit = async (data: { text: string; media: FileList; videoUrl: string }) => {
    const text = mode === "News" ? data.text?.trim() || "" : "";
    const media = formats ? data.media?.[0] || null : null;
    const videoUrl = checkingLink ? data.videoUrl.trim() : "";
    setApiError("");
    if (checkingLink && !externalScan) {
      setApiError("Confirm that sampled frames can be sent to Sightengine to check a video link.");
      return;
    }
    if (mode === "Image" || mode === "Video") setAnalysisResult(null);
    setImageTraceResult(null);
    setDefenseKit(null);
    setLocalLoading(true);
    setLoading(true);
    const uploadingVideo = mode === "Video" && !checkingLink;
    const signal = uploadingVideo ? undefined : AbortSignal.timeout(ANALYSIS_TIMEOUT_MS);
    if (mode === "Video") setVideoStatus(checkingLink ? "Fetching and checking the YouTube video…" : "Uploading video…");

    try {
      const formData = new FormData();
      if (text) formData.append("text", text);
      if (media) formData.append("media", media);
      if (videoUrl) formData.append("videoUrl", videoUrl);
      if ((media || videoUrl) && externalScan) formData.append("externalScan", "true");
      formData.append("explanationMode", explanationMode);

      const { ok, status, result } = uploadingVideo
        ? await uploadVideo(formData, setVideoStatus)
        : await fetch(`${API_BASE_URL}/api/analyze`, { method: "POST", body: formData, signal })
          .then(async (response) => ({ ok: response.ok, status: response.status, result: await jsonResponse(response) }));
      if (!ok) throw new Error(result?.message || `Analysis request failed (${status}).`);
      if (!result) {
        throw new Error(
          "The verification service returned an invalid response. Ensure the backend is running and VITE_API_URL points to it.",
        );
      }
      if (!result.success || !result.claimVerification) {
        throw new Error(result.message || "The verification service returned an incomplete result.");
      }
      const provenance = result.mediaVerification?.provenance;
      if (media && provenance?.browserFallback !== false && ["interpreter_missing", "package_missing", "runtime_blocked", "verification_failed"].includes(provenance?.c2pa?.status)) {
        try {
          const credentials = await readBrowserCredentials(media);
          if (credentials) provenance.c2pa = credentials;
        } catch {
          // Keep the server outcome if the browser cannot read this format.
        }
      }

      setAnalysisResult({ ...result, claimText: text, hasMedia: Boolean(media || videoUrl), hasImage: isImage(media) });
      if (!media) setPreview(null);
    } catch (error) {
      setApiError(signal?.aborted
        ? "The check timed out. Please try again."
        : error.message || "Unable to analyze content right now.");
      setAnalysisResult(null);
    } finally {
      setLocalLoading(false);
      setLoading(false);
    }
  };

  const handleImageTrace = async () => {
    if (!lastMediaFile || !isImage(lastMediaFile)) return;
    setTraceLoading(true);
    setApiError("");
    try {
      const formData = new FormData();
      formData.append("image", lastMediaFile);
      formData.append("hint", analysisResult?.claimText || "");
      const response = await fetch(`${API_BASE_URL}/api/image-trace`, { method: "POST", body: formData });
      const result = await jsonResponse(response);
      if (!response.ok) throw new Error(result?.message || "Related web search failed.");
      setImageTraceResult(result);
    } catch (error) {
      setApiError(error.message || "Related web search failed.");
    } finally {
      setTraceLoading(false);
    }
  };

  const handleDefenseKit = async () => {
    const claim = analysisResult?.claimVerification;
    if (!analysisResult || !claim) return;
    setDefenseLoading(true);
    setApiError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/defense-kit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claim: analysisResult.claimText,
          explanation: claim.summary,
          verdict: claim.verdict,
          sourceLinks: claim.evidence || [],
        }),
      });
      const result = await jsonResponse(response);
      if (!response.ok) throw new Error(result?.message || "Defense kit generation failed.");
      setDefenseKit(result);
    } catch (error) {
      setApiError(error.message || "Defense kit generation failed.");
    } finally {
      setDefenseLoading(false);
    }
  };

  const claim = analysisResult?.claimVerification;
  const media = analysisResult?.mediaVerification;
  const imageScan = mode === "Image" ? media?.visualScan : undefined;
  const imageScore = imageScan?.status === "completed" ? imageScan.score : undefined;
  const imageVerdict = typeof imageScore === "number"
    ? imageScore > 0.5 ? "Likely AI-generated" : "Likely not AI-generated"
    : "AI verdict unavailable";
  const isGeneralAnswer = ["direct", "rag", "researched", "web_research", "research"].includes(claim?.mode ?? "");
  const isAgentUnavailable = claim?.mode === "unavailable";
  const claimHeading = isGeneralAnswer ? "AI answer" : isAgentUnavailable ? "AI service" : "Claim verification";
  const claimStatus = isGeneralAnswer
    ? claim?.mode === "direct" ? "Direct answer" : "Researched answer"
    : isAgentUnavailable ? "AI unavailable" : label(claim?.verdict);
  const claimSummary = isGeneralAnswer ? (analysisResult?.answer || claim?.summary)
    : claim?.explanation?.[explanationMode] || (explanationMode === "simple" || !claim?.explanation
      ? claim?.summary : "This explanation is unavailable. Run the check again to retry.");

  return (
    <section ref={sectionRef} className="dt-section">
      <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-5">
          <p className="check-fade text-sm uppercase tracking-[0.35em] text-[var(--accent)]">Verification Command Center</p>
          <h2 className="check-fade text-4xl font-semibold uppercase leading-tight md:text-6xl">
            Check an image, video, or news claim.
          </h2>
          <p className="check-fade max-w-xl text-base leading-8 text-white/65">
            Choose News to verify a claim against sources, or choose Image or Video to inspect the original file.
          </p>
          {mode === "News" && <ExplanationModeSwitcher value={explanationMode} onChange={setExplanationMode} />}
        </div>

        <div className="grid gap-6">
          <form onSubmit={handleSubmit(onSubmit)} className="check-fade rounded-[2rem] border border-white/10 bg-white/5 p-6">
            <fieldset className={mode ? "mb-6" : undefined} disabled={localLoading || traceLoading || defenseLoading}>
              <legend className="mb-3 text-sm font-medium text-white/75">What do you want to check?</legend>
              <div className="grid grid-cols-3 gap-2">
                {checkModes.map(option => <button key={option} type="button" aria-pressed={mode === option}
                  onClick={() => selectMode(option)}
                  className={`rounded-xl border px-2 py-3 text-sm font-semibold transition focus-visible:outline focus-visible:outline-[var(--accent)] ${mode === option ? "border-[var(--accent)] bg-[var(--accent)]/15 text-white" : "border-white/15 bg-black/20 text-white/70 hover:border-white/40 hover:text-white"}`}>
                  {option}
                </button>)}
              </div>
            </fieldset>
            {mode === "News" && <>
            <label htmlFor="news-claim" className="mb-3 block text-sm uppercase tracking-[0.25em] text-white/55">News claim</label>
            <textarea
              id="news-claim"
              maxLength={400}
              rows={6}
              className="mb-4 w-full rounded-[1.5rem] border border-white/10 bg-black/30 px-4 py-4 text-white outline-none placeholder:text-white/25 focus:border-[var(--accent)]/55"
              placeholder="Paste the headline, caption, or statement to verify..."
              {...register("text", {
                validate: (value) => {
                  if (!value?.trim()) return "Enter a news claim to verify.";
                  if (value.trim().length < 12) return "Add more context so evidence can be retrieved accurately.";
                  return true;
                },
              })}
            />
            {errors.text ? <p className="mb-4 text-sm text-[var(--accent)]">{errors.text.message}</p> : null}
            </>}

            {mode === "Video" && <fieldset disabled={localLoading} className="mb-4 flex gap-5 text-sm text-white/75">
              <legend className="mb-2 font-medium">Video source</legend>
              {(["upload", "link"] as const).map(source => (
                <label key={source} className="flex items-center gap-2">
                  <input type="radio" name="video-source" checked={videoInput === source} onChange={() => {
                    setVideoInput(source);
                    setPreview(null);
                    setExternalScan(false);
                    setAnalysisResult(null);
                    setApiError("");
                  }} />
                  {source === "upload" ? "Upload a file" : "YouTube link"}
                </label>
              ))}
            </fieldset>}
            {checkingLink && <>
              <label htmlFor="youtube-video" className="mb-2 block text-sm font-medium">YouTube video link</label>
              <input id="youtube-video" type="url" disabled={localLoading} maxLength={2048}
                placeholder="https://www.youtube.com/watch?v=…"
                className="mb-2 block w-full rounded-xl border border-white/15 bg-black/25 p-3"
                {...register("videoUrl", { required: "Enter a YouTube video link." })} />
              {errors.videoUrl && <p className="mb-3 text-sm text-[var(--accent)]">{errors.videoUrl.message}</p>}
              <label className="mb-4 flex items-start gap-2 text-sm text-white/70">
                <input type="checkbox" checked={externalScan} disabled={localLoading} onChange={event => setExternalScan(event.target.checked)} />
                Send sampled frames to Sightengine for an AI-generation estimate.
              </label>
            </>}

            {formats && mediaRegistration && <>
            <label htmlFor="check-media" className="mb-3 block text-sm uppercase tracking-[0.25em] text-white/55">Upload {mode?.toLowerCase()}</label>
            <input
              key={mode}
              id="check-media"
              type="file"
              accept={formats.accept}
              disabled={localLoading || traceLoading}
              className="mb-3 block w-full rounded-[1rem] border border-dashed border-white/15 bg-black/25 px-4 py-4 text-sm text-white/60 file:mr-4 file:rounded-full file:border-0 file:bg-[var(--accent)] file:px-4 file:py-2 file:text-white"
              {...mediaRegistration}
              onChange={(event) => {
                mediaRegistration.onChange(event);
                setExternalScan(false);
                setPreview(event.target.files?.[0]);
                setAnalysisResult(null);
                setImageTraceResult(null);
              }}
            />
            <p className="mb-4 text-xs leading-5 text-white/45">{formats.names}. Maximum 100 MB.</p>
            {previewUrl && lastMediaFile ? (
              <div className="mb-5 rounded-[1rem] border border-white/10 bg-black/20 p-3">
                {isImage(lastMediaFile) ? (
                  <div className="relative mx-auto w-fit max-w-full overflow-hidden rounded-[0.7rem]">
                    <img src={previewUrl} alt="Selected upload preview" className="block max-h-48 max-w-full object-contain" />
                    {mode === "Image" && localLoading && <span aria-hidden="true" className="dt-image-scan" />}
                  </div>
                ) : (
                  <video src={previewUrl} controls className="max-h-48 w-full rounded-[0.7rem]" />
                )}
                <p className="mt-2 text-xs text-white/55">{lastMediaFile.name} · {fileSize(lastMediaFile.size)}</p>
              </div>
            ) : null}
            {errors.media ? <p className="mb-4 text-sm text-[var(--accent)]">{errors.media.message}</p> : null}
            {mediaFiles?.length > 0 && <label className="mb-4 flex items-start gap-2 text-sm text-white/70">
              <input type="checkbox" checked={externalScan} onChange={event => setExternalScan(event.target.checked)} />
              Send {mode === "Image" ? "this image" : "sampled video frames"} to Sightengine for an optional visual check.
            </label>}
            </>}
            {apiError ? <p className="mb-4 text-sm text-[var(--accent)]">{apiError}</p> : null}
            {mode && <button disabled={localLoading} type="submit" className="dt-button w-full">{localLoading ? "Verifying evidence..." : mode === "News" ? "Verify news claim" : `Check ${mode.toLowerCase()}`}</button>}
            {mode !== "News" && <Link to="/complaint/new" className="mt-4 inline-block text-sm underline">Report misuse from a post URL</Link>}
          </form>

          {mode && (analysisResult || localLoading) && <div className="rounded-[2rem] border border-white/10 bg-[linear-gradient(180deg,rgba(255,59,59,0.08),rgba(255,255,255,0.02))] p-6" aria-live="polite">
            <p className="mb-4 text-sm uppercase tracking-[0.3em] text-white/45">Result</p>
            {analysisResult ? (
              <div className="space-y-6">
                <div className="grid gap-4 md:grid-cols-2">
                  {analysisResult.claimText && <div className="rounded-[1.25rem] border border-white/10 bg-black/20 p-4">
                    <p className="text-xs uppercase tracking-[0.22em] text-white/45">{claimHeading}</p>
                    <p className="mt-2 text-2xl font-semibold uppercase" style={{ color: confidenceColor(isGeneralAnswer ? "true" : claim?.verdict) }}>{claimStatus}</p>
                    <p className="mt-3 text-sm leading-6 text-white/70">{claimSummary}</p>
                    {claim?.confidence !== null && claim?.confidence !== undefined ? <p className="mt-3 text-xs text-white/48">Evidence-strength estimate: {claim.confidence}%</p> : null}
                  </div>}
                </div>

                {media && analysisResult.claimText && <div className="rounded-[1.25rem] border border-white/10 bg-black/20 p-4">
                  <p className="text-xs uppercase tracking-[0.22em] text-white/45">Claim ↔ media consistency</p>
                  <p className="mt-2 text-lg font-semibold uppercase text-white">{label(analysisResult.claimMediaConsistency?.status)}</p>
                  <p className="mt-2 text-sm leading-6 text-white/70">{analysisResult.claimMediaConsistency?.reason}</p>
                </div>}

                {media?.source === "youtube" && <p className="text-sm text-white/70">
                  This check uses sampled frames from YouTube. The score estimates AI-generation or editing signals in those frames.
                </p>}
                {media?.provenance && media.source !== "youtube" && <div className="space-y-3 rounded-[1.25rem] border border-white/10 p-4">
                  <h3 className="font-semibold">Local metadata findings</h3>
                  <p className="text-sm">{metadataMessages[media.provenance.metadata.status]}</p>
                  <dl className="grid grid-cols-2 gap-2 break-words text-sm text-white/70">
                    {Object.entries(media.provenance.metadata.tags).map(([key,value]) =>
                      <div key={key}><dt className="text-white/50">{key}</dt><dd>{String(value)}</dd></div>)}
                  </dl>
                  {media.provenance.c2pa.status !== "none_found" && <>
                    <h3 className="font-semibold">Content Credentials</h3>
                    <p>{credentialMessages[media.provenance.c2pa.status]}</p>
                    {media.provenance.c2pa.source === "browser" && <p className="text-sm">Checked locally in this browser.</p>}
                    {media.provenance.c2pa.signer && <p>Reported signer · {media.provenance.c2pa.signer}</p>}
                  </>}
                  <p>{provenanceSummary(media.provenance.c2pa)}</p>
                </div>}
                {imageScan ? (
                  <div className="space-y-2 rounded-[1.25rem] border border-white/10 p-4">
                    <h3 className="font-semibold">{imageVerdict}</h3>
                    {typeof imageScore === "number" ? (
                      <p className="flex flex-wrap items-baseline gap-x-2">
                        <span>Estimated AI score</span>
                        <strong className="tabular-nums">{new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 2 }).format(imageScore)}</strong>
                      </p>
                    ) : (
                      <p>{imageScan.status === "completed" ? "The scan returned no score." : scanMessages[imageScan.status]}</p>
                    )}
                    {typeof imageScore === "number" && imageScore > 0.5 && <ImageGuidance score={imageScore} />}
                  </div>
                ) : media?.visualScan && <div className="space-y-2 rounded-[1.25rem] border border-white/10 p-4">
                  <h3 className="font-semibold">{media.source === "youtube" ? "YouTube video scan" : "Optional Sightengine scan"}</h3>
                  {media.source === "youtube" && <p className="font-medium">
                    {media.visualScan.status === "completed" && typeof media.visualScan.score === "number"
                      ? media.visualScan.score > 0.5 ? "AI-generation signals detected in sampled frames" : "Low AI-generation signals in sampled frames"
                      : "Inconclusive"}
                  </p>}
                  {(media.visualScan.failures?.length ? media.visualScan.failures : [media.visualScan.status])
                    .map(status => <p key={status}>{scanMessages[status]}</p>)}
                  {media.visualScan.variables?.length ? <p>{media.visualScan.variables.join(", ")}</p> : null}
                  {media.visualScan.scope === "sampled_frames" && <p>
                    Coverage is limited to sampled video frames. {media.visualScan.framesScanned !== undefined &&
                      `${media.visualScan.framesScanned} of ${media.visualScan.framesSampled} sampled frames scored.`}
                  </p>}
                  {typeof media.visualScan.score === "number" && <p>
                    {media.visualScan.scope === "sampled_frames" ? "Average sampled-frame AI-generation or editing estimate" : "AI-generation or editing estimate"} · {new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 2 }).format(media.visualScan.score)}
                  </p>}
                </div>}
                {media?.url ? <a href={media.url} target="_blank" rel="noreferrer" className="text-sm text-[var(--accent)] underline">Open securely stored media</a> : null}
                {media?.uploadError ? <p className="text-xs text-white/45">Media storage: {media.uploadError}</p> : null}

                {claim?.claimBreakdown?.length ? (
                  <div className="space-y-2">
                    <p className="text-xs uppercase tracking-[0.24em] text-white/45">Claim breakdown</p>
                    {claim.claimBreakdown.map((item, index) => <div key={`${item.claim}-${index}`} className="rounded-[1rem] border border-white/10 bg-black/20 p-3 text-sm text-white/70"><span className="font-medium text-white">{label(item.verdict)}:</span> {item.claim} {item.reason ? `— ${item.reason}` : ""}</div>)}
                  </div>
                ) : null}

                <EvidenceList title="Evidence" items={claim?.evidence} />

                {claim?.uncertainties?.length ? <div><p className="text-xs uppercase tracking-[0.24em] text-white/45">Uncertainties</p><p className="mt-2 text-sm leading-6 text-white/65">{claim.uncertainties.join(" ")}</p></div> : null}
                {mode !== "Image" && analysisResult.nextSteps?.length ? <div className="space-y-2"><p className="text-xs uppercase tracking-[0.24em] text-white/45">What should I do next?</p>{analysisResult.nextSteps.map((step, index) => <p key={`${step}-${index}`} className="text-sm leading-6 text-white/72">{index + 1}. {step}</p>)}</div> : null}

                <div className="flex flex-wrap gap-3">
                  {media && (mode === "Image" || mode === "Video") && (
                    <Link className="dt-button" to="/complaint/new" state={{ scanToken: analysisResult.reportScanToken }}>
                      Report misuse of my image or video
                    </Link>
                  )}
                  {analysisResult.claimText && <button type="button" className="dt-button" onClick={handleDefenseKit}>{defenseLoading ? "Generating..." : "Generate defense kit"}</button>}
                  {analysisResult.hasImage ? <button type="button" className="dt-button-muted" onClick={handleImageTrace}>{traceLoading ? "Searching..." : "Related web search"}</button> : null}
                </div>

                {defenseKit ? <div className="space-y-3 rounded-[1.5rem] border border-white/10 bg-black/20 p-5"><p className="text-xs uppercase tracking-[0.24em] text-white/42">Defense kit</p><p className="text-sm leading-7 text-white/74">{defenseKit.evidenceSummary}</p><p className="rounded-[1rem] border border-white/10 bg-white/5 p-4 text-sm leading-7 text-white/78">{defenseKit.complaintText}</p>{defenseKit.actions?.map((item, index) => <p key={`${item}-${index}`} className="text-sm text-white/72">{index + 1}. {item}</p>)}</div> : null}
                {imageTraceResult ? <div className="space-y-3 rounded-[1.5rem] border border-white/10 bg-black/20 p-5"><p className="text-xs uppercase tracking-[0.24em] text-white/42">Related web search</p><p className="text-sm leading-7 text-white/68">{imageTraceResult.note}</p>{imageTraceResult.similarResults?.map((item) => <a key={item.url} href={item.url} target="_blank" rel="noreferrer" className="block rounded-[1rem] border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/75">{item.title || item.url}</a>)}</div> : null}
              </div>
            ) : <p className="text-sm text-white/55">{mode === "Video" ? videoStatus : mode === "News" ? "Checking your claim…" : "Checking your image…"}</p>}
          </div>}
        </div>
      </div>
    </section>
  );
}

export default CheckSection;
