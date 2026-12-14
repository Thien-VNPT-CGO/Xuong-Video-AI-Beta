# Cài Cloudflare Tunnel cho Mr. Thiên - Xưởng Video AI trên Windows.
# Yêu cầu: đã đăng nhập Cloudflare và domain đã nằm trong tài khoản Cloudflare.
#
# Cách dùng (PowerShell Administrator):
#   powershell -ExecutionPolicy Bypass -File deploy\cloudflared\setup-tunnel.ps1 -Domain video.tenmien.vn
#
# Lần đầu sẽ mở trình duyệt để đăng nhập Cloudflare.

param(
  [Parameter(Mandatory = $true)]
  [string]$Domain,
  [string]$TunnelName = 'xuong-video-ai'
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$exe = Join-Path $root 'tools\cloudflared.exe'
if (-not (Test-Path $exe)) {
  $exe = (Get-Command cloudflared -ErrorAction SilentlyContinue)?.Source
}
if (-not $exe) {
  throw 'Không tìm thấy cloudflared. Tải cloudflared-windows-amd64.exe vào thư mục tools\cloudflared.exe.'
}

$cloudflaredDir = Join-Path $env:USERPROFILE '.cloudflared'
New-Item -ItemType Directory -Force $cloudflaredDir | Out-Null
$cert = Join-Path $cloudflaredDir 'cert.pem'

if (-not (Test-Path $cert)) {
  Write-Host '── Đăng nhập Cloudflare (mở trình duyệt) ──'
  & $exe tunnel login
  if (-not (Test-Path $cert)) { throw 'Đăng nhập Cloudflare chưa hoàn tất (thiếu cert.pem).' }
}

Write-Host "── Tạo tunnel '$TunnelName' (bỏ qua nếu đã có) ──"
& $exe tunnel create $TunnelName 2>$null

$listJson = & $exe tunnel list --output json | ConvertFrom-Json
$tunnel = $listJson | Where-Object { $_.name -eq $TunnelName } | Select-Object -First 1
if (-not $tunnel) { throw "Không tìm thấy tunnel '$TunnelName' sau khi tạo." }

$configPath = Join-Path $cloudflaredDir 'config.yml'
$config = @"
tunnel: $($tunnel.id)
credentials-file: $cloudflaredDir\$($tunnel.id).json

ingress:
  - hostname: $Domain
    service: http://127.0.0.1:8787
  - service: http_status:404
"@
Set-Content -Path $configPath -Value $config -Encoding utf8
Write-Host "Đã ghi cấu hình: $configPath"

Write-Host "── Trỏ DNS $Domain → tunnel ──"
& $exe tunnel route dns $TunnelName $Domain

Write-Host '── Cài cloudflared làm service tự khởi động ──'
& $exe service install
Start-Service cloudflared -ErrorAction SilentlyContinue

Write-Host ''
Write-Host "✅ Tunnel đã chạy. Kiểm tra: https://$Domain/api/health"
Write-Host "   Nếu chưa lên, chạy: cloudflared tunnel run $TunnelName"
