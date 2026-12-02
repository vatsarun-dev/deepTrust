param([string]$Python = "python")

$ErrorActionPreference = "Stop"

function Invoke-Checked([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Program exited with code $LASTEXITCODE."
    }
}

$backend = Join-Path $PSScriptRoot "backend"
Push-Location $backend
try {
    Invoke-Checked "npm.cmd" @("ci")
    if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env" }
    Invoke-Checked $Python @("-m", "venv", ".venv")
    $interpreter = Join-Path $backend ".venv\Scripts\python.exe"
    Invoke-Checked $interpreter @("-m", "pip", "install", "-r", "requirements.txt")
    Invoke-Checked "node.exe" @("--input-type=module", "-e", "import {execFileSync} from 'node:child_process'; import {exiftoolPath} from 'exiftool-vendored'; process.stdout.write(execFileSync(await exiftoolPath(), ['-ver']));")
} finally {
    Pop-Location
}

Push-Location (Join-Path $PSScriptRoot "frontend")
try {
    Invoke-Checked "npm.cmd" @("ci")
} finally {
    Pop-Location
}

Invoke-Checked "ffmpeg.exe" @("-version")
Invoke-Checked "ffprobe.exe" @("-version")
Invoke-Checked $interpreter @("-c", "from PIL import Image; from c2pa import Context, Reader, C2paError")
