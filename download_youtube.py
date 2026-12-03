"""Download one YouTube video into the DeepTrust downloads folder."""

import argparse
from importlib.util import find_spec
from pathlib import Path
import re
import shutil
import subprocess
import sys
from urllib.parse import parse_qs, urlsplit


def youtube_video_url(value: str) -> str:
    try:
        url = urlsplit(value.strip())
    except ValueError as error:
        raise argparse.ArgumentTypeError("Enter a valid YouTube video link.") from error

    video_id = ""
    path = url.path.strip("/").split("/")
    if url.scheme in {"https", "http"}:
        if url.hostname in {"youtu.be", "www.youtu.be"} and len(path) == 1:
            video_id = path[0]
        elif url.hostname in {"youtube.com", "www.youtube.com", "m.youtube.com"}:
            if path == ["watch"]:
                video_id = parse_qs(url.query).get("v", [""])[0]
            elif len(path) == 2 and path[0] in {"shorts", "live", "embed"}:
                video_id = path[1]

    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
        raise argparse.ArgumentTypeError("Enter a YouTube link for a single video.")
    return f"https://www.youtube.com/watch?v={video_id}"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", type=youtube_video_url, help="YouTube video link")
    parser.add_argument("--max-height", type=int, choices=(360, 480, 720, 1080, 2160),
                        default=480, help="Maximum video height in pixels (default: 480)")
    args = parser.parse_args()

    if find_spec("yt_dlp") is None:
        parser.exit(1, 'Install yt-dlp first: python -m pip install -U "yt-dlp[default]"\n')

    output_dir = Path(__file__).resolve().parent / "downloads"
    can_merge = shutil.which("ffmpeg") and shutil.which("ffprobe")
    height = args.max_height
    progressive = f"b[height<={height}][ext=mp4]/b[height<={height}]"
    video_format = f"bv[height<={height}][ext=mp4]+ba[ext=m4a]/{progressive}" if can_merge else progressive
    command = [
        sys.executable, "-m", "yt_dlp",
        "--ignore-config", "--no-playlist", "--no-overwrites", "--windows-filenames",
        "--paths", str(output_dir),
        "--output", f"%(title).140B [%(id)s] [max-{height}p].%(ext)s",
        "--format", video_format,
        "--print", "after_move:Saved to %(filepath)s", "--no-simulate",
    ]
    if shutil.which("node"):
        command.extend(["--js-runtimes", "node"])

    return subprocess.run([*command, "--", args.url], check=False).returncode


if __name__ == "__main__":
    raise SystemExit(main())
