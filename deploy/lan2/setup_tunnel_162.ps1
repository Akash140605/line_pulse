# Dixon MES - remote access (Cloudflare quick tunnel) on the host 192.168.2.162 too (11-12-2026)
# .111 keeps its own tunnel; this gives .162 one of its own (its own trycloudflare address), kept running by the
# scheduled task "Dixon MES tunnel keep" (every minute, as SYSTEM). Run ON 192.168.2.162 as Administrator:
#   powershell -ExecutionPolicy Bypass -File C:\xampp\htdocs\ems-dashboard\deploy\lan2\setup_tunnel_162.ps1
# It: 1. puts cloudflared.exe in C:\Program Files (x86)\cloudflared (from the copy the update brought, checked by SHA-256)
#     2. opens the remote door (Apache 127.0.0.1:8090, only the app and its API - as on .111) and restarts Apache
#     3. makes the task and starts the tunnel, then shows its address (also on the admin page Remote access of .162)
# To stop it: admin page Remote access on .162 -> Stop tunnel  (or: schtasks /delete /tn "Dixon MES tunnel keep" /f)
param(
  [string]$Root  = 'C:\xampp\htdocs\ems-dashboard',
  [string]$Xampp = 'C:\xampp'
)
$ErrorActionPreference = 'Stop'
$Sha = '555B46C85582461D189CAC30D14AD05480D612613801BE9F110B8CE08C5B2113'
function Ok($t)   { Write-Host "   OK  $t" -ForegroundColor Green }
function Step($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host 'Run this in PowerShell "Run as Administrator".' -ForegroundColor Red; exit 1 }
foreach ($f in "$Root\backend\admin\tunnel_keep.php", "$Root\deploy\lan2\linepulse-remote.conf.txt", "$Root\deploy\lan2\bin\cloudflared.zip") {
  if (-not (Test-Path $f)) { Write-Host "$f not found - wait for the update task to bring the new version." -ForegroundColor Red; exit 1 }
}

Step 'cloudflared'
$cfDir = 'C:\Program Files (x86)\cloudflared'; $cf = "$cfDir\cloudflared.exe"
if ((Test-Path $cf) -and (Get-FileHash $cf -Algorithm SHA256).Hash -eq $Sha) { Ok 'already there' } else {
  $tmp = Join-Path $env:TEMP 'cf162'; Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  Expand-Archive "$Root\deploy\lan2\bin\cloudflared.zip" -DestinationPath $tmp -Force
  if ((Get-FileHash "$tmp\cloudflared.exe" -Algorithm SHA256).Hash -ne $Sha) { Write-Host 'cloudflared.exe is not the expected file (SHA-256) - stopped.' -ForegroundColor Red; exit 1 }
  New-Item -ItemType Directory -Force $cfDir | Out-Null
  Copy-Item "$tmp\cloudflared.exe" $cf -Force; Remove-Item $tmp -Recurse -Force
  Ok "installed in $cfDir (SHA-256 checked)"
}

Step 'Remote door (Apache 127.0.0.1:8090)'
$extra = "$Xampp\apache\conf\extra\linepulse-remote.conf"
Copy-Item "$Root\deploy\lan2\linepulse-remote.conf.txt" $extra -Force
$conf = "$Xampp\apache\conf\httpd.conf"
if (-not (Select-String -Path $conf -Pattern 'linepulse-remote\.conf' -Quiet)) {
  Copy-Item $conf "$conf.before-tunnel" -Force
  Add-Content -Path $conf -Value "`r`n# 11-12-2026 Line Pulse remote access door (Cloudflare tunnel of this PC)`r`nInclude conf/extra/linepulse-remote.conf" -Encoding ASCII
  Ok 'Include added (httpd.conf copy kept as httpd.conf.before-tunnel)'
} else { Ok 'Include already there' }
if (-not (Select-String -Path $conf -Pattern '^\s*LoadModule rewrite_module' -Quiet)) { Write-Host 'mod_rewrite is off in httpd.conf - the door needs it. Stopped.' -ForegroundColor Red; exit 1 }
# httpd -t writes "Syntax OK" on stderr: run it through cmd so PowerShell does not stop on it (11-12-2026)
$t = cmd /c "$Xampp\apache\bin\httpd.exe -t 2>&1"
if ($LASTEXITCODE -ne 0) {
  Write-Host "Apache config test failed: $t" -ForegroundColor Red
  if (Test-Path "$conf.before-tunnel") { Copy-Item "$conf.before-tunnel" $conf -Force; Write-Host '   httpd.conf put back as it was.' }
  exit 1
}
Ok 'Apache config test passed'
$ap = Get-CimInstance Win32_Service | Where-Object { $_.Name -like 'Apache*' } | Select-Object -First 1
if ($ap) { Restart-Service -Name $ap.Name -Force; Start-Sleep 4; Ok "Apache ($($ap.Name)) restarted" } else { Write-Host 'Apache is not a Windows service - restart it in the XAMPP Control Panel, then run this again.' -ForegroundColor Red; exit 1 }
$c = New-Object Net.Sockets.TcpClient; try { $c.Connect('127.0.0.1', 8090); Ok 'door answers on 127.0.0.1:8090' } catch { Write-Host 'The door (127.0.0.1:8090) does not answer.' -ForegroundColor Red; exit 1 } finally { $c.Close() }

Step 'Tunnel'
$tr = "$Xampp\php\php-win.exe $Root\backend\admin\tunnel_keep.php"
schtasks /create /tn 'Dixon MES tunnel keep' /sc minute /mo 1 /tr $tr /ru SYSTEM /rl HIGHEST /f | Out-Null
Ok 'task "Dixon MES tunnel keep" every minute'
& "$Xampp\php\php.exe" "$Root\backend\admin\tunnel_keep.php" --quick
Start-Sleep 12
$url = & "$Xampp\php\php.exe" -r "chdir('$Root/backend'); require 'lib/clock.php'; require 'lib/tunnel.php'; echo tunnel_status()['url'] ?? '';"
if ($url) { Ok "tunnel running: $url" } else { Write-Host '   the tunnel is starting - its address shows in a minute on the admin page Remote access of .162' -ForegroundColor Yellow }
