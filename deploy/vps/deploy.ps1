# Trien khai / cap nhat may chu ban quyen len VPS bang mot lenh.
#   powershell -ExecutionPolicy Bypass -File deploy\vps\deploy.ps1
#   powershell -ExecutionPolicy Bypass -File deploy\vps\deploy.ps1 -HostName 103.167.89.125 -SshTarget ubm-vps
param(
  [string]$SshTarget = "ubm-vps",
  [string]$Domain = "xuong-video-ai-beta.duckdns.org",
  [switch]$SkipPack,
  [switch]$InstallOnly
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $root

$tarball = Join-Path $root "release\xuongvideo-vps.tar.gz"

if (-not $InstallOnly) {
  if (-not $SkipPack) {
    Write-Host "[1/4] Dong goi server..." -ForegroundColor Cyan
    & powershell -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "pack.ps1")
    if ($LASTEXITCODE -ne 0) { throw "pack.ps1 failed" }
  }
  if (-not (Test-Path $tarball)) { throw "Missing $tarball" }

  Write-Host "[2/4] Upload len $SshTarget..." -ForegroundColor Cyan
  scp $tarball "${SshTarget}:/tmp/"
  if ($LASTEXITCODE -ne 0) { throw "scp tarball failed" }
  scp (Join-Path $PSScriptRoot "install.sh") "${SshTarget}:/tmp/"
  if ($LASTEXITCODE -ne 0) { throw "scp install.sh failed" }
}

Write-Host "[3/4] Cai dat / cap nhat tren VPS..." -ForegroundColor Cyan
ssh -o ServerAliveInterval=30 $SshTarget "bash /tmp/install.sh $Domain"
if ($LASTEXITCODE -ne 0) { throw "install.sh failed on server" }

Write-Host "[4/4] Kiem tra tu may Windows..." -ForegroundColor Cyan
try {
  $health = Invoke-RestMethod "https://$Domain/api/health" -TimeoutSec 20
  Write-Host ("OK: " + ($health | ConvertTo-Json -Compress)) -ForegroundColor Green
} catch {
  Write-Host "Chua truy cap duoc https://$Domain/api/health - $($_.Exception.Message)" -ForegroundColor Yellow
  Write-Host "Kiem tra DNS/cong 80,443 tren VPS." -ForegroundColor Yellow
  exit 1
}
