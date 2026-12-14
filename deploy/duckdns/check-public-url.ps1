param(
  [string]$Domain = "xuong-video-ai-beta.duckdns.org"
)

$ErrorActionPreference = "Continue"
$ok = $true

Write-Host "== Kiem tra $Domain ==" -ForegroundColor Cyan

# 1. DNS
try {
  $addresses = (Resolve-DnsName $Domain -Type A -ErrorAction Stop | Where-Object { $_.IPAddress }).IPAddress
  if ($addresses) {
    Write-Host "DNS      : $($addresses -join ', ')" -ForegroundColor Green
  } else {
    Write-Host "DNS      : khong co ban ghi A" -ForegroundColor Red
    $ok = $false
  }
} catch {
  Write-Host "DNS      : loi - $($_.Exception.Message)" -ForegroundColor Red
  $ok = $false
}

# 2. Cong 80
foreach ($port in 80, 443) {
  $result = Test-NetConnection -ComputerName $Domain -Port $port -WarningAction SilentlyContinue
  if ($result.TcpTestSucceeded) {
    Write-Host "TCP $port   : OK" -ForegroundColor Green
  } else {
    Write-Host "TCP $port   : khong ket noi duoc" -ForegroundColor Yellow
    if ($port -eq 80) { $ok = $false }
  }
}

# 3. API health
try {
  $response = Invoke-WebRequest -Uri "http://$Domain/api/health" -TimeoutSec 20 -UseBasicParsing
  $body = $response.Content
  if ($body -match '"ok"\s*:\s*true') {
    Write-Host "/api/health: $body" -ForegroundColor Green
  } else {
    Write-Host "/api/health: phan hoi khong dung - $body" -ForegroundColor Red
    $ok = $false
  }
} catch {
  $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
  $text = if ($_.ErrorDetails.Message) { $_.ErrorDetails.Message } else { $_.Exception.Message }
  Write-Host "/api/health: loi $status - $text" -ForegroundColor Red
  if ($text -match 'SessionTimeout|ajax_response_xml_root') {
    Write-Host "-> Request dang bi giao dien router chan. Xem deploy/duckdns/README.md buoc 2." -ForegroundColor Yellow
  }
  $ok = $false
}

Write-Host ""
if ($ok) {
  Write-Host "KET LUAN: Domain da tro dung vao app." -ForegroundColor Green
  exit 0
} else {
  Write-Host "KET LUAN: Chua san sang. Xem huong dan trong deploy/duckdns/README.md." -ForegroundColor Yellow
  exit 1
}
