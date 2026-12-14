# Dong goi server de upload len VPS Ubuntu/Debian.
#   powershell -ExecutionPolicy Bypass -File deploy\vps\pack.ps1
# Ket qua: release\xuongvideo-vps.tar.gz
param(
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $root

if (-not $SkipBuild) {
  Write-Host "[1/3] Build server + client..." -ForegroundColor Cyan
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "build failed" }
}

$required = @(
  "server\dist\index.js",
  "client\dist\index.html",
  "server\prisma\template.db"
)
foreach ($file in $required) {
  if (-not (Test-Path $file)) { throw "Missing $file - run npm run build first." }
}

$stage = Join-Path $env:TEMP ("xuongvideo-vps-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $stage | Out-Null

try {
  Copy-Item "package.json", "package-lock.json" $stage
  New-Item -ItemType Directory -Path "$stage\server\prisma", "$stage\client", "$stage\deploy\vps" -Force | Out-Null

  Copy-Item "server\package.json" "$stage\server"
  Copy-Item "server\dist" "$stage\server" -Recurse
  Copy-Item "server\prisma\schema.prisma" "$stage\server\prisma"
  Copy-Item "server\prisma\template.db" "$stage\server\prisma"
  Copy-Item "server\scripts" "$stage\server" -Recurse

  Copy-Item "client\package.json" "$stage\client"
  Copy-Item "client\dist" "$stage\client" -Recurse

  Copy-Item "deploy\vps\backup.sh" "$stage\deploy\vps"
  Copy-Item "deploy\vps\install.sh" "$stage\deploy\vps"

  New-Item -ItemType Directory -Path "release" -Force | Out-Null
  $target = Join-Path $root "release\xuongvideo-vps.tar.gz"
  if (Test-Path $target) { Remove-Item $target -Force }

  Write-Host "[2/3] Packing tarball..." -ForegroundColor Cyan
  tar -czf $target -C $stage .
  if ($LASTEXITCODE -ne 0) { throw "tar failed" }

  $sizeMb = [math]::Round((Get-Item $target).Length / 1MB, 1)
  Write-Host ""
  Write-Host "[3/3] OK: release\xuongvideo-vps.tar.gz ($sizeMb MB)" -ForegroundColor Green
  Write-Host "Upload: scp release\xuongvideo-vps.tar.gz root@IP_VPS:/tmp/" -ForegroundColor Yellow
  Write-Host "Install: scp deploy\vps\install.sh root@IP_VPS:/tmp/" -ForegroundColor Yellow
  Write-Host "         ssh root@IP_VPS 'bash /tmp/install.sh xuong-video-ai-beta.duckdns.org'" -ForegroundColor Yellow
}
finally {
  if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
}
