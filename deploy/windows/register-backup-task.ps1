# Đăng ký Task Scheduler sao lưu hằng ngày lúc 03:00 (chạy Administrator).
param(
  [string]$Time = '03:00'
)

$ErrorActionPreference = 'Stop'
$script = (Resolve-Path (Join-Path $PSScriptRoot 'backup.ps1')).Path
$taskName = 'MrThien-XuongVideoAI-Backup'

schtasks /Create /TN $taskName /TR "powershell -NoProfile -ExecutionPolicy Bypass -File \"$script\"" /SC DAILY /ST $Time /RU SYSTEM /RL HIGHEST /F
if ($LASTEXITCODE -ne 0) { throw 'Không tạo được task sao lưu.' }

Write-Host "✅ Đã đăng ký sao lưu hằng ngày lúc $Time (task: $taskName)."
Write-Host '   Bản sao lưu nằm trong thư mục backups\ (giữ 30 ngày).'
