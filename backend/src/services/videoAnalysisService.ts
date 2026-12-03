import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { scanImage, scanConfiguration, type ScanFailure } from "./imageDetectionService.js";

const execFileAsync = promisify(execFile);
const FRAME_POSITIONS = [0.5, 0.03, 0.97, 0.25, 0.75];
const FRAME_BUDGET_MS = 20_000;

async function inspectVideo(filePath: string, signal: AbortSignal) {
  const { stdout } = await execFileAsync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "json",
      filePath,
    ],
    { windowsHide: true, signal },
  );
  const duration = Number(JSON.parse(stdout)?.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0)
    throw new Error("Video duration could not be determined.");
  return duration;
}

async function extractFrames(filePath: string, duration: number, signal: AbortSignal) {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), "deeptrust-frames-"),
  );
  const framePaths: string[] = [];
  try {
    for (let index = 0; index < FRAME_POSITIONS.length; index += 1) {
      if (signal.aborted) break;
      const output = path.join(directory, `frame-${index + 1}.jpg`);
      const timestamp = Math.max(
        0,
        Math.min(duration - 0.05, duration * FRAME_POSITIONS[index]),
      );
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-ss",
          String(timestamp),
          "-noaccurate_seek",
          "-i",
          filePath,
          "-frames:v",
          "1",
          "-vf",
          "scale=640:640:force_original_aspect_ratio=decrease",
          "-q:v",
          "3",
          output,
        ],
        {
          windowsHide: true,
          signal,
        },
      ).catch(error => {
        if (!signal.aborted) throw error;
      });
      if ((await fs.stat(output).catch(() => null))?.size) framePaths.push(output);
    }
    return { directory, framePaths };
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true }).catch(() => null);
    throw error;
  }
}

export async function analyzeVideo(file: { path: string }) {
  const configuration = scanConfiguration();
  if (configuration) return { ...configuration, mediaType: "video", syntheticMedia: { status: "ANALYSIS_UNAVAILABLE" } };
  let frameDirectory: string | undefined;
  const frameDeadline = AbortSignal.timeout(FRAME_BUDGET_MS);
  try {
    const duration = await inspectVideo(file.path, frameDeadline);
    const { directory, framePaths } = await extractFrames(file.path, duration, frameDeadline);
    frameDirectory = directory;
    const providerDeadline = AbortSignal.timeout(15_000);
    const results = await Promise.all(framePaths.map(frame => scanImage(frame, providerDeadline)));
    const scores = results.flatMap(result => result.status === "completed" ? [result.score] : []);
    const failures = [...new Set<ScanFailure>(results.flatMap(result => result.status === "completed" ? [] : [result.status]))];
    if (frameDeadline.aborted && framePaths.length < FRAME_POSITIONS.length) failures.unshift("frame_extraction_timeout");
    const status = failures.length ? failures[0] : scores.length ? "completed" : "frame_extraction_failed";
    return {
      status,
      mediaType: "video",
      scope: "sampled_frames" as const,
      score: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
      framesScanned: scores.length,
      framesSampled: FRAME_POSITIONS.length,
      failures,
      syntheticMedia: { status: status === "completed" ? "INCONCLUSIVE" : "ANALYSIS_UNAVAILABLE" },
    };
  } catch (error) {
    const status: ScanFailure = frameDeadline.aborted ? "frame_extraction_timeout" : "frame_extraction_failed";
    return { status, mediaType: "video", scope: "sampled_frames" as const, syntheticMedia: { status: "ANALYSIS_UNAVAILABLE" } };
  } finally {
    if (frameDirectory) await fs.rm(frameDirectory, { recursive: true, force: true }).catch(() => null);
  }
}
