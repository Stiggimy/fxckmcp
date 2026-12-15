param(
  [string]$ProjectDir = '',
  [int]$Port = 9494,
  [string]$ExtraArgs = '--funnel --no-open'
)

# Single-instance mutex so duplicate watchdogs never fight (handles abandoned mutexes cleanly)
$mutex = New-Object System.Threading.Mutex($false, "Local\FxckMcp_Watchdog_Singleton_$Port")
$hasHandle = $false
try {
  $hasHandle = $mutex.WaitOne(0, $false)
} catch [System.Threading.AbandonedMutexException] {
  $hasHandle = $true
}
if (-not $hasHandle) {
  $mutex.Dispose()
  exit 0
}

$rootDir = Split-Path -Parent $PSScriptRoot
if (-not $ProjectDir) { $ProjectDir = $rootDir }
$logDir = Join-Path $rootDir 'logs'
New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
$log = Join-Path $logDir 'watchdog.log'
$healthUrl = "http://127.0.0.1:$Port/health"
$cfgDir = Join-Path $env:USERPROFILE '.fxckmcp'
$tokenFile = Join-Path $cfgDir 'token'
$configFile = Join-Path $cfgDir 'config.json'

function Write-Log([string]$msg) {
  try {
    if ((Test-Path $log) -and ((Get-Item $log -ErrorAction SilentlyContinue).Length -gt 262144)) {
      $prev = $log + '.1'
      if (Test-Path $prev) { Remove-Item $prev -Force -ErrorAction SilentlyContinue }
      Move-Item $log $prev -Force -ErrorAction SilentlyContinue
    }
    $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    Add-Content -Path $log -Value "$ts $msg" -Encoding UTF8 -ErrorAction SilentlyContinue
  } catch {}
}

function Test-ServerHealth {
  try {
    $resp = Invoke-RestMethod -Uri $healthUrl -Method Get -TimeoutSec 4 -ErrorAction Stop
    return ($resp -and $resp.ok -eq $true -and $resp.service -eq 'FxckMcp')
  } catch { return $false }
}

function Get-PublicUrl {
  try {
    if (Test-Path $configFile) {
      $cfg = Get-Content $configFile -Raw -ErrorAction Stop | ConvertFrom-Json
      if ($cfg -and $cfg.publicUrl) { return [string]$cfg.publicUrl }
    }
  } catch {}
  return ''
}

function Test-PublicFunnel {
  try {
    $pub = Get-PublicUrl
    if (-not $pub -or -not (Test-Path $tokenFile)) { return $true }
    $tok = (Get-Content $tokenFile -Raw -ErrorAction Stop).Trim()
    if (-not $tok) { return $true }
    $headers = @{ Authorization = "Bearer $tok"; Accept = 'application/json' }
    $resp = Invoke-RestMethod -Uri ($pub.TrimEnd('/') + '/mcp') -Method Get -Headers $headers -TimeoutSec 8 -ErrorAction Stop
    return ($resp -and $resp.status -eq 'online')
  } catch { return $false }
}

function Ensure-Funnel {
  if ($ExtraArgs -notmatch '--funnel') { return }
  try {
    $tsRaw = (& tailscale status --json 2>&1) -join "`n"
    if ($tsRaw) {
      try {
        $tsObj = $tsRaw | ConvertFrom-Json
        if ($tsObj.BackendState -and $tsObj.BackendState -ne 'Running') {
          Write-Log "Tailscale BackendState=$($tsObj.BackendState) - attempting tailscale up"
          & tailscale up --accept-routes=false *> $null
        }
      } catch {}
    }
    $st = (& tailscale funnel status 2>&1) -join "`n"
    if (-not ($st -match "127\.0\.0\.1:$Port")) {
      Write-Log "Tailscale Funnel missing 127.0.0.1:$Port - re-enabling funnel --bg $Port"
      & tailscale funnel --bg $Port *> $null
    }
  } catch {}
}

function Get-PortScopedNodes {
  try {
    $escapedRoot = [regex]::Escape($rootDir)
    return Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object {
      $cmd = [string]$_.CommandLine
      if (-not $cmd) { return $false }
      $matchesInstall = ($cmd -match $escapedRoot) -and ($cmd -match 'fxckmcp\.js|server\.js')
      if (-not $matchesInstall) { return $false }
      $matchesPort = ($cmd -match "(?:--port\s+$Port\b)")
      if ($matchesPort) { return $true }
      # Also match child server.js spawned by our fxckmcp.js launcher for this port
      if ($cmd -match 'server\.js') {
        $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($_.ParentProcessId)" -ErrorAction SilentlyContinue
        if ($parent -and $parent.CommandLine -match "(?:--port\s+$Port\b)") { return $true }
      }
      return $false
    }
  } catch { return @() }
}

function Restart-FxckMcp([string]$reason) {
  Write-Log "Restarting FxckMcp ($reason)"
  try {
    Get-PortScopedNodes | ForEach-Object {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
  } catch {}

  Start-Sleep -Milliseconds 900
  $nodeExe = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
  if (-not $nodeExe) { $nodeExe = 'C:\Program Files\nodejs\node.exe' }

  $launcher = Join-Path $rootDir 'fxckmcp.js'
  $cleanExtra = ($ExtraArgs -replace "(?:^|\s)--port\s+\d+(?=\s|$)", ' ').Trim()
  $safeProjectDir = if ($ProjectDir -match '^[A-Za-z]:\\$') { $ProjectDir + '\' } else { $ProjectDir.TrimEnd('\') }
  $argStr = "`"$launcher`" `"$safeProjectDir`" --port $Port $cleanExtra".Trim()
  Start-Process -FilePath $nodeExe -ArgumentList $argStr -WorkingDirectory $rootDir -WindowStyle Hidden

  Start-Sleep -Seconds 5
  Ensure-Funnel
  if (Test-ServerHealth) {
    Write-Log "FxckMcp online and healthy on 127.0.0.1:$Port"
  } else {
    Write-Log 'FxckMcp launched; awaiting health on next cycle'
  }
}

Write-Log "Watchdog started (PID=$PID, Port=$Port, Project=$ProjectDir)"
$failCount = 0
$funnelFailCount = 0
$cycle = 0

try {
  while ($true) {
    if (Test-ServerHealth) {
      $failCount = 0
      if (($cycle % 3) -eq 0 -and ($ExtraArgs -match '--funnel')) {
        Ensure-Funnel
        if (Test-PublicFunnel) {
          if ($funnelFailCount -gt 0) { Write-Log 'Public Tailscale Funnel recovered' }
          $funnelFailCount = 0
        } else {
          $funnelFailCount++
          Write-Log "Public Tailscale Funnel probe failed ($funnelFailCount/2)"
          if ($funnelFailCount -ge 2) {
            & tailscale funnel --bg $Port *> $null
            $funnelFailCount = 0
          }
        }
      }
    } else {
      $nodeAlive = @(Get-PortScopedNodes)
      if ($nodeAlive.Count -eq 0) {
        Restart-FxckMcp 'process not running'
        $failCount = 0
      } else {
        $failCount++
        Write-Log "Health probe failed ($failCount/2)"
        if ($failCount -ge 2) {
          Restart-FxckMcp 'unresponsive /health after 2 probes'
          $failCount = 0
        }
      }
    }
    $cycle++
    Start-Sleep -Seconds 15
  }
} finally {
  if ($hasHandle) {
    try { $mutex.ReleaseMutex() } catch {}
  }
  $mutex.Dispose()
}
