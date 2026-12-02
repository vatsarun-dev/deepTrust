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

Open the Vite address printed in the terminal and navigate to /check. Vite proxies API requests to localhost:5000. On macOS/Linux use `cp .env.example .env`, `python3 -m venv .venv`, `source .venv/bin/activate`, then `python -m pip install -r requirements.txt`. In production set VITE_API_URL at frontend build time to your updated backend. The existing Netlify configuration points to the original hosted backend.

## Configure features in backend/.env
- **News verification:** set TVLY_API_KEY (or TAVILY_API_KEY), OPENROUTER_API_KEY, and optionally OPENROUTER_MODEL to a model available on your account. Restart the backend. Each claim triggers one Tavily search, then OpenRouter receives up to five source excerpts. Check the linked sources and their dates. Citation ID checks cannot establish that a conclusion follows from an excerpt.
- **Embedded Content Credentials:** the backend uses `PYTHON_BIN` when set and otherwise runs the interpreter inside `backend/.venv`. Configure `C2PA_TRUST_ANCHORS` with an absolute path to a PEM bundle of roots you trust. The analysis uses explicit AI actions from the active trusted manifest.
- **Optional visual scan:** set SIGHTENGINE_API_USER and SIGHTENGINE_API_SECRET. Install FFmpeg (both ffmpeg and ffprobe on PATH) to score sampled video frames. Select the external-scan checkbox to send media to the provider. Frame scores can miss short edits, audio impersonation, and generators outside the detector’s coverage.
- **Metadata:** ExifTool runs locally by default for supported uploads and reports selected EXIF, XMP, and container fields such as camera tags, timestamps, and software or encoder tags. These are descriptive fields. If the evidence cannot establish origin, the report says so.
- **C2PA fallback:** if the server Python verifier fails, the backend retries locally with the Content Authenticity Initiative’s WebAssembly SDK. The upload page can retry in the browser if both server verifiers fail and no custom server trust anchors are configured.
- **In-app AI estimates:** after users opt in, Sightengine runs during the same upload. For videos, verify both `ffmpeg -version` and `ffprobe -version` work in the backend terminal. Sightengine estimates cover only the sampled frames. Google’s public AI Content Detection documentation does not specify a SynthID watermark result, so DeepTrust does not offer SynthID checks.
- **Storage:** verification uploads are temporary and deleted after processing. When MongoDB is configured, the app records the claim, sources, and analysis results, including displayed metadata. Private misuse cases store URLs, notes, scan summaries, statuses, and references. Case creation does not accept evidence files.

## Private misuse reports

Set `MONGODB_URI` and `AUTH_SESSION_SECRET` in `backend/.env`, then restart the backend. Generate a session secret with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Sign in again after updating. Under **Report misuse**, start with a post URL or use the reporting action after checking an image or video. Cases and PDF exports require the owner's signed session. Existing complaint records without an owner stay outside this dashboard, and the former public uploads path is disabled.

The dashboard prepares a draft for [YouTube's Privacy Complaint Process](https://support.google.com/youtube/answer/142443) or a generic platform request. It also prepares a draft for India's [National Cyber Crime Reporting Portal](https://cybercrime.gov.in/). File there directly and record the portal's acknowledgement in the case afterward.

### NCRP access for direct filing

The [PIB release on NCRP integrations](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2238253&lang=1&reg=3) describes APIs for banks and Sanchar Saathi. The [PIB release on deepfake reporting](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2294949&lang=1&reg=3) describes citizen-facing reporting on NCRP. The public materials and this checkout provide no approved third-party filing access for DeepTrust.

Ask I4C whether DeepTrust can be onboarded for a supported submission API or prefilled handoff. Request the approved categories for deepfake and impersonation complaints, required fields and permitted evidence, the citizen consent and verification flow, test credentials and environment, retry and idempotency rules, and the official acknowledgement and status response format.

## TypeScript build and deployment
The backend uses TypeScript ES modules. Run `npm run build` in `backend` before `npm start`. Include `backend/src/services/contentCredentials.py` and the installed Python environment when deploying the compiled backend.

The frontend uses TypeScript and React TSX. Run `npm run lint` and `npm run build` from `frontend`. Both packages expose `npm run typecheck`.

## Check the installation
Run `npm test` in backend and `npm run build` in frontend. Try a camera photo, a stripped screenshot and a short MP4. Without positive evidence, expect INCONCLUSIVE. A trusted signed creation action declaring trained algorithmic media yields AI_GENERATED. An AI_EDITED result indicates a declared AI contribution. These results cannot identify a person, establish consent or determine whether the event depicted happened.
