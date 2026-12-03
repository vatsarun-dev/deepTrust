import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { backendRoot } from "../config/paths.js";
import { validateUploadedMedia } from "./mediaStorageService.js";

const run = promisify(execFile);
const MAX_BYTES = 25 * 1024 * 1024;
let activeDownloads = 0;

export function youtubeVideoUrl(value: string) {
  const invalid = () => Object.assign(new Error("Enter a link to a single YouTube video or Short."), { status: 400 });
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid();
  }
  if (!["https:", "http:"].includes(url.protocol)) throw invalid();
  let id = "";
  const [section, segment, ...remaining] = url.pathname.split("/").filter(Boolean);
  if (["youtu.be", "www.youtu.be"].includes(url.hostname) && !segment) {
    id = section || "";
  } else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
    if (section === "watch" && !segment) id = url.searchParams.get("v") || "";
    if (["shorts", "live", "embed"].includes(section) && !remaining.length) id = segment || "";
  }
  if (!/^[\w-]{11}$/.test(id)) throw invalid();
  return `https://www.youtube.com/watch?v=${id}`;
}

export async function downloadYoutubeVideo(url: string) {
  const canonicalUrl = youtubeVideoUrl(url);
  if (activeDownloads >= 2) {
    throw Object.assign(new Error("Video link checks are busy. Please try again shortly."), { status: 429 });
  }
  activeDownloads += 1;
  let directory: string | undefined;
  try {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "deeptrust-youtube-"));
    const interpreter = process.env.PYTHON_BIN?.trim() || path.join(backendRoot, ".venv",
      ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"]));
    try {
      await run(interpreter, [
        "-m", "yt_dlp", "--ignore-config", "--no-plugin-dirs", "--no-playlist",
        "--use-extractors", "youtube",
        "--js-runtimes", "node", "--socket-timeout", "8", "--retries", "1", "--fragment-retries", "1",
        "--match-filters", "duration <= 600 & !is_live",
        "--max-filesize", "25M", "--format", "bv*[height<=480][ext=mp4]/bv*[height<=480][ext=webm]",
        "--output", "video.%(ext)s", "--", canonicalUrl,
      ], { cwd: directory, timeout: 35_000, windowsHide: true });
    } catch (error) {
      if (error.killed) throw Object.assign(new Error("Fetching the video from YouTube timed out. Try again or upload a file."), { status: 504 });
      if (error.code === "ENOENT" || String(error.stderr).includes("No module named yt_dlp")) {
        throw Object.assign(new Error("The YouTube downloader is unavailable. Upload a video file instead."), { status: 503 });
      }
      throw Object.assign(new Error("YouTube did not provide a downloadable copy. Check that the video is public, or upload a file."), { status: 422 });
    }
    for (const [extension, mimetype] of [["mp4", "video/mp4"], ["webm", "video/webm"]]) {
      const filePath = path.join(directory, `video.${extension}`);
      const stats = await fs.stat(filePath).catch(() => null);
      if (!stats?.size || stats.size > MAX_BYTES) continue;
      const file = { path: filePath, mimetype };
      await validateUploadedMedia(file);
      return file;
    }
    throw Object.assign(new Error("Use a YouTube video under 10 minutes with a downloadable copy under 25 MB, or upload a file."), { status: 422 });
  } catch (error) {
    if (directory) await fs.rm(directory, { recursive: true, force: true }).catch(() => null);
    throw error;
  } finally {
    activeDownloads -= 1;
  }
}
