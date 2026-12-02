import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { scanImage, scanConfiguration, type ScanFailure } from "./imageDetectionService.js";

const execFileAsync = promisify(execFile);
const FRAME_POSITIONS = [0.03, 0.25, 0.5, 0.75, 0.97];

async function inspectVideo(filePath: string) {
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
    { windowsHide: true, timeout: 15000 },
  );
  const duration = Number(JSON.parse(stdout)?.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0)
    throw new Error("Video duration could not be determined.");
  return duration;
}

async function extractFrames(filePath: string, duration: number) {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), "deeptrust-frames-"),
  );
  const framePaths: string[] = [];
  try {
    for (let index = 0; index < FRAME_POSITIONS.length; index += 1) {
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
          "-i",
          filePath,
          "-frames:v",
          "1",
          "-q:v",
          "3",
          output,
        ],
        {
          windowsHide: true,
          timeout: 30000,
        },
      );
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
  try {
    const duration = await inspectVideo(file.path);
    const { directory, framePaths } = await extractFrames(file.path, duration);
    frameDirectory = directory;
    const results = await Promise.all(framePaths.map(frame => scanImage(frame)));
    const scores = results.flatMap(result => result.status === "completed" ? [result.score] : []);
    const failures = [...new Set(results.flatMap(result => result.status === "completed" ? [] : [result.status]))];
    const status = failures.length ? failures[0] : scores.length ? "completed" : "frame_extraction_failed";
    return {
      status,
      mediaType: "video",
      scope: "sampled_frames" as const,
      score: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
      framesScanned: scores.length,
      framesSampled: framePaths.length,
      failures,
      syntheticMedia: { status: status === "completed" ? "INCONCLUSIVE" : "ANALYSIS_UNAVAILABLE" },
    };
  } catch (error) {
    const status: ScanFailure = error?.killed ? "timeout" : "frame_extraction_failed";
    return { status, mediaType: "video", scope: "sampled_frames" as const, syntheticMedia: { status: "ANALYSIS_UNAVAILABLE" } };
  } finally {
    if (frameDirectory) await fs.rm(frameDirectory, { recursive: true, force: true }).catch(() => null);
  }
}
