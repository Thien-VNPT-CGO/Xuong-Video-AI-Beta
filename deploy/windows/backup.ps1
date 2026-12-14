# Sao lưu database + cấu hình production (chạy được khi server đang chạy).
# Có thể đăng ký Task Scheduler hằng ngày bằng register-backup-task.ps1.

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $root

node server\scripts\backup-db.mjs
if ($LASTEXITCODE -ne 0) { throw 'Sao lưu thất bại.' }
