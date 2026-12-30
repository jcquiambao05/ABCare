# ============================================================
# ABCare OmniFlow - First-time setup (Windows PowerShell)
# Usage: powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1
#
# Keep this file ASCII only. Windows PowerShell 5.1 misreads
# UTF-8 symbols as quotes, which breaks the script.
# ============================================================
$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

function Invoke-Checked([string]$Step, [scriptblock]$Command) {
    & $Command
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[ERROR] $Step failed" -ForegroundColor Red
        exit 1
    }
}

function New-Secret {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    return -join ($bytes | ForEach-Object { '{0:x2}' -f $_ })
}

Write-Host "ABCare OmniFlow - Setup" -ForegroundColor Cyan

# 1. Check Docker
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Docker not found. Install Docker Desktop first." -ForegroundColor Red
    exit 1
}
Invoke-Checked "Docker Compose check" { docker compose version }

# 2. Create .env with random secrets. An existing file is never changed.
$envPath = Join-Path (Get-Location) ".env"
if (-not (Test-Path $envPath)) {
    $text = [System.IO.File]::ReadAllText((Join-Path (Get-Location) ".env.example"))
    $text = $text.Replace("CHANGE_ME_generate_a_random_64_char_hex_string", (New-Secret))
    $text = $text.Replace("CHANGE_ME_generate_another_random_64_char_hex_string", (New-Secret))
    [System.IO.File]::WriteAllText($envPath, $text)
    Write-Host "[OK] .env created with random secrets" -ForegroundColor Green
}

$port = "3100"
$match = Select-String -Path $envPath -Pattern '^APP_PORT=(\d+)' | Select-Object -Last 1
if ($match) { $port = $match.Matches[0].Groups[1].Value }
$url = "http://localhost:$port"

# 3. Build and start
#    On a slow PC, build on a fast PC and copy abccare-images.tar.gz here first.
if (Test-Path "abccare-images.tar.gz") {
    Invoke-Checked "Image load" { docker load -i abccare-images.tar.gz }
} else {
    Invoke-Checked "Image build" { docker compose build app }
}
Invoke-Checked "Service start" { docker compose up -d }

# 4. Wait for the app
Write-Host "Waiting for the app to be ready..." -ForegroundColor Cyan
$ready = $false
for ($i = 1; $i -le 60 -and -not $ready; $i++) {
    try {
        $response = Invoke-WebRequest -Uri "$url/api/health" -UseBasicParsing -TimeoutSec 3
        $ready = ($response.StatusCode -eq 200)
    } catch {
        Start-Sleep -Seconds 2
    }
}
if (-not $ready) {
    Write-Host "[ERROR] App did not start in time. Check: docker compose logs app" -ForegroundColor Red
    exit 1
}

Write-Host "[OK] ABCare OmniFlow is running: $url" -ForegroundColor Green
# Accounts without their own password get a random temporary one, shown once
Invoke-Checked "First passwords" { docker compose exec -T app node build/first-passwords.js }
Start-Process $url
