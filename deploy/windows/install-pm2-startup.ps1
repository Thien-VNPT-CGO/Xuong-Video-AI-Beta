# Chạy PowerShell với quyền Administrator.
# Cài đặt Mr. Thiên - Xưởng Video AI chạy 24/7 trên Windows bằng PM2 + tự khởi động cùng máy.

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $root

Write-Host '── 1. Kiểm tra Node.js ──'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'Chưa cài Node.js. Cài Node.js 20+ từ https://nodejs.org rồi chạy lại.'
}
node -v
npm -v

Write-Host '── 2. Kiểm tra cấu hình production ──'
if (-not (Test-Path 'server\.env.production')) {
  throw 'Thiếu server\.env.production. Chạy: npm run env:prod  (rồi sửa PUBLIC_BASE_URL + MUSE_*).'
}

Write-Host '── 3. Cài dependency & build ──'
npm install
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Build thất bại.' }

Write-Host '── 4. Đồng bộ database production ──'
npm run db:push:prod
if ($LASTEXITCODE -ne 0) { throw 'Không đồng bộ được database production.' }

Write-Host '── 5. Cài PM2 + tự khởi động cùng Windows ──'
if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) {
  npm install -g pm2
}
npm install -g pm2-windows-startup

New-Item -ItemType Directory -Force logs | Out-Null

pm2 delete mrthien-xuong-video-ai 2>$null
pm2 start ecosystem.config.cjs
pm2 save
pm2-startup install

Write-Host ''
Write-Host '✅ Đã cài đặt xong.'
Write-Host '   Kiểm tra:   pm2 status'
Write-Host '   Xem log:    pm2 logs mrthien-xuong-video-ai'
Write-Host '   Khởi động lại sau khi sửa code: npm run build && pm2 restart mrthien-xuong-video-ai'
Write-Host '   Health:     http://127.0.0.1:8787/api/health'
