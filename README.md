# DeepTrust
Open **/check** to inspect an original image or video, verify a news claim, or submit both. The media check works without an account, a database, or API keys. The claim checker needs Tavily and OpenRouter.

## Run locally on Windows
Install Node.js 22.23.4+ (or 24.22.1+), Python 3.10+, and FFmpeg including ffprobe. Put Python and both FFmpeg tools on PATH. From the project root, run setup in PowerShell:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup-windows.ps1
```

The script installs the two Node lockfiles, creates `backend/.venv`, verifies Python imports, and checks ExifTool, FFmpeg, and ffprobe. Pass `-Python C:\path\to\python.exe` if needed.

From the project root, run these commands in separate terminals:

```powershell
npm.cmd --prefix backend run dev
npm.cmd --prefix frontend run dev
```

Open the Vite address printed in the terminal and navigate to /check. Vite proxies API requests to `http://127.0.0.1:5000` by default. If it cannot reach the backend, check `http://127.0.0.1:5000/api/health` and confirm the backend process is running. If the backend uses a different port, set `VITE_API_URL` in `frontend/.env` and restart Vite. On macOS/Linux use `cp .env.example .env`, `python3 -m venv .venv`, `source .venv/bin/activate`, then `python -m pip install -r requirements.txt`. In production set VITE_API_URL at frontend build time to your updated backend. The existing Netlify configuration points to the original hosted backend.

## Configure features in backend/.env
- **News verification:** set TVLY_API_KEY (or TAVILY_API_KEY), OPENROUTER_API_KEY, and optionally OPENROUTER_MODEL to a model available on your account. Restart the backend. Each claim triggers one Tavily search, then OpenRouter receives up to five source excerpts. Check the linked sources and their dates. Citation ID checks cannot establish that a conclusion follows from an excerpt.
- **Embedded Content Credentials:** the backend uses `PYTHON_BIN` when set and otherwise runs the interpreter inside `backend/.venv`. Configure `C2PA_TRUST_ANCHORS` with an absolute path to a PEM bundle of roots you trust. The analysis uses explicit AI actions from the active trusted manifest.
- **Optional visual scan:** set SIGHTENGINE_API_USER and SIGHTENGINE_API_SECRET. Install FFmpeg (both ffmpeg and ffprobe on PATH) to score sampled video frames. Select the external-scan checkbox to send media to the provider. Frame scores can miss short edits, audio impersonation, and generators outside the detector’s coverage.
- **Metadata:** ExifTool runs locally by default for supported uploads and reports selected EXIF, XMP, and container fields such as camera tags, timestamps, and software or encoder tags. These are descriptive fields. If the evidence cannot establish origin, the report says so.
- **Browser C2PA fallback:** if the server verifier fails, the upload page retries the original file locally using the Content Authenticity Initiative’s browser SDK and its trust settings.
- **SynthID:** open [Google’s SynthID Detector](https://synthid.com/) from the image or video form or the media report on `/check`. Upload the original file on Google’s site to run the watermark check and see the result there.
- **Storage:** verification uploads are temporary and deleted after processing. When MongoDB is configured, the app records the claim, sources, and analysis results, including displayed metadata. Complaint uploads use the existing separate storage flow.

## TypeScript build and deployment
The backend uses TypeScript ES modules. Run `npm run build` in `backend` before `npm start`. Include `backend/src/services/contentCredentials.py` and the installed Python environment when deploying the compiled backend.

The frontend uses TypeScript and React TSX. Run `npm run lint` and `npm run build` from `frontend`. Both packages expose `npm run typecheck`.

## Check the installation
Run `npm test` in backend and `npm run build` in frontend. Try a camera photo, a stripped screenshot and a short MP4. Without positive evidence, expect INCONCLUSIVE. A trusted signed creation action declaring trained algorithmic media yields AI_GENERATED. An AI_EDITED result indicates a declared AI contribution. These results cannot identify a person, establish consent or determine whether the event depicted happened.
