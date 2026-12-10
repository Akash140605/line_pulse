# Line Pulse on IIS, ON THIS PC (192.168.2.111), next to Apache (10-12-2026, plant: "IIS pe bhi chalana hai, sab same,
# parallel mein").
#
# Run ONCE, in PowerShell "Run as Administrator":
#     powershell -ExecutionPolicy Bypass -File C:\xampp\htdocs\ems-dashboard\deploy\iis\setup_local.ps1
#
# One copy of the software, one set of data: IIS serves the SAME folder Apache serves (C:\xampp\htdocs\ems-dashboard)
# with the SAME PHP (C:\xampp\php) under the SAME Windows account as the Apache service (LocalSystem) — so the logins,
# settings, entries and the settings database are the same on both. An entry made on one shows on the other.
#   Apache  http://192.168.2.111:8080/ems-dashboard/frontend/dist/   (unchanged — the remote link keeps using it)
#   IIS     http://192.168.2.111:8081/ems-dashboard/frontend/dist/   (new)
#
# What it does: IIS CGI feature (FastCGI) · PHP registered for FastCGI · app pool "LinePulse" (LocalSystem) · site
# "LinePulse" on port 8081 with the application /ems-dashboard · firewall rule for 8081 · checks that the app answers and
# that settings / data / code are NOT served. Apache, its port, the databases and the data are not touched.
# Running it again is safe. To remove: IIS Manager → delete site "LinePulse" and app pool "LinePulse".

param(
  [int]$Port = 8081,
  [string]$App = 'C:\xampp\htdocs\ems-dashboard',
  [string]$Php = 'C:\xampp\php',
  [string]$Site = 'LinePulse',
  [string]$Pool = 'LinePulse',
  [string]$SiteRoot = 'C:\inetpub\linepulse'
)

$ErrorActionPreference = 'Stop'
$appcmd = Join-Path $env:windir 'system32\inetsrv\appcmd.exe'
$cgi = Join-Path $Php 'php-cgi.exe'
$problems = @()
function Step($t) { Write-Host ""; Write-Host "== $t" -ForegroundColor Cyan }
function Ok($t) { Write-Host "   OK   $t" -ForegroundColor Green }
function Warn($t) { Write-Host "   !!   $t" -ForegroundColor Yellow; $script:problems += $t }
function AppCmd { $out = & $appcmd @args 2>&1; if ($LASTEXITCODE -ne 0) { throw "appcmd $($args -join ' ') -> $out" }; $out }

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Please run this in PowerShell "Run as Administrator".' -ForegroundColor Red; exit 1 }
if (-not (Test-Path $appcmd)) { throw 'IIS is not installed on this PC (appcmd.exe missing).' }
if (-not (Test-Path $cgi)) { throw "PHP for FastCGI not found: $cgi" }
if (-not (Test-Path "$App\web.config")) { throw "$App\web.config is missing: it keeps settings and data from being served. Copy it there first." }
$busy = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
if ($busy -and -not ((& $appcmd list site /name:$Site 2>$null) -match $Site)) { throw "Port $Port is already used by another program. Run again with -Port <another port>." }

Step '1. IIS FastCGI (CGI feature)'
$f = Get-WindowsOptionalFeature -Online -FeatureName IIS-CGI
if ($f.State -ne 'Enabled') { Enable-WindowsOptionalFeature -Online -FeatureName IIS-CGI -All -NoRestart | Out-Null; Ok 'CGI / FastCGI turned on' } else { Ok 'CGI / FastCGI already on' }
foreach ($x in 'IIS-StaticContent', 'IIS-DefaultDocument', 'IIS-RequestFiltering', 'IIS-HttpCompressionStatic', 'IIS-HttpErrors') {
  if ((Get-WindowsOptionalFeature -Online -FeatureName $x).State -ne 'Enabled') { Enable-WindowsOptionalFeature -Online -FeatureName $x -All -NoRestart | Out-Null }
}
Ok 'static files, default document, request filtering, compression'

Step '2. PHP (the same PHP as Apache) for FastCGI'
$fcgi = & $appcmd list config /section:system.webServer/fastCgi
if ($fcgi -notmatch [regex]::Escape($cgi)) {
  AppCmd set config /section:system.webServer/fastCgi "/+[fullPath='$cgi',maxInstances='8',instanceMaxRequests='10000',activityTimeout='300',requestTimeout='300',idleTimeout='600']" /commit:apphost | Out-Null
  AppCmd set config /section:system.webServer/fastCgi "/+[fullPath='$cgi'].environmentVariables.[name='PHPRC',value='$Php']" /commit:apphost | Out-Null
  AppCmd set config /section:system.webServer/fastCgi "/+[fullPath='$cgi'].environmentVariables.[name='PHP_FCGI_MAX_REQUESTS',value='10000']" /commit:apphost | Out-Null
  Ok "registered $cgi"
} else { Ok 'already registered' }

Step '3. App pool (same Windows account as the Apache service: LocalSystem)'
if (-not ((& $appcmd list apppool /name:$Pool 2>$null) -match $Pool)) { AppCmd add apppool /name:$Pool | Out-Null }
AppCmd set apppool $Pool /managedRuntimeVersion:"" /managedPipelineMode:Integrated /startMode:AlwaysRunning /processModel.identityType:LocalSystem /processModel.idleTimeout:00:00:00 /recycling.periodicRestart.time:00:00:00 | Out-Null
Ok "app pool $Pool"

Step "4. Site $Site on port $Port, application /ems-dashboard = $App"
New-Item -ItemType Directory -Force -Path $SiteRoot | Out-Null
Set-Content -Path "$SiteRoot\index.html" -Encoding UTF8 -Value '<!doctype html><meta http-equiv="refresh" content="0;url=/ems-dashboard/frontend/dist/"><a href="/ems-dashboard/frontend/dist/">Line Pulse</a>'
if (-not ((& $appcmd list site /name:$Site 2>$null) -match $Site)) {
  AppCmd add site /name:$Site /bindings:"http/*:${Port}:" /physicalPath:$SiteRoot | Out-Null
}
AppCmd set site $Site "/[path='/'].applicationPool:$Pool" | Out-Null
$appPath = "$Site/ems-dashboard"
if ((& $appcmd list app "$appPath" 2>$null) -match 'ems-dashboard') {
  AppCmd set app "$appPath" /applicationPool:$Pool | Out-Null
  AppCmd set vdir "$appPath/" /physicalPath:$App | Out-Null
} else {
  AppCmd add app /site.name:$Site /path:/ems-dashboard /physicalPath:$App /applicationPool:$Pool | Out-Null
}
AppCmd unlock config /section:system.webServer/handlers | Out-Null
AppCmd unlock config /section:system.webServer/modules | Out-Null
$h = & $appcmd list config "$appPath" /section:system.webServer/handlers
if ($h -notmatch 'PHP_LinePulse') {
  AppCmd set config "$appPath" /section:system.webServer/handlers "/+[@start,name='PHP_LinePulse',path='*.php',verb='GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS',modules='FastCgiModule',scriptProcessor='$cgi',resourceType='Either',requireAccess='Script']" /commit:apphost | Out-Null
}
# anonymous visitors run as the app pool account (LocalSystem, as Apache)
AppCmd set config "$appPath" /section:system.webServer/security/authentication/anonymousAuthentication /userName:"" /commit:apphost | Out-Null
AppCmd start site /site.name:$Site 2>$null | Out-Null
AppCmd recycle apppool /apppool.name:$Pool | Out-Null
Ok "http://localhost:$Port/ems-dashboard/frontend/dist/"

Step "5. Firewall: other PCs may open port $Port"
if (-not (Get-NetFirewallRule -DisplayName "Line Pulse IIS $Port" -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName "Line Pulse IIS $Port" -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Any | Out-Null
}
Ok "inbound TCP $Port allowed"

Step '6. Checks'
Start-Sleep -Seconds 2
function Code($u) { try { (Invoke-WebRequest -UseBasicParsing -Uri $u -TimeoutSec 30).StatusCode } catch { if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 } } }
$b = "http://localhost:$Port/ems-dashboard"
try { $v = (Invoke-WebRequest -UseBasicParsing "$b/frontend/dist/version.json" -TimeoutSec 30).Content; Ok "app: $v" } catch { Warn "the app page does not open: $($_.Exception.Message)" }
$t = Code "$b/backend/api/server_time.php"; if ($t -eq 200) { Ok 'PHP answers' } else { Warn "PHP does not answer (HTTP $t) — see C:\xampp\php\logs or the IIS log" }
foreach ($p in '/backend/config/db.php', '/backend/data/users.json', '/backend/lib/auth.php', '/frontend/src/App.jsx', '/backend/config/hvir.sample.php') {
  $c = Code "$b$p"
  if ($c -eq 404 -or $c -eq 403) { Ok "not served: $p ($c)" } else { Warn "SERVED ($c): $p — stop the site in IIS Manager and tell the developer" }
}

Write-Host ""
if ($problems.Count) { Write-Host 'Still to look at:' -ForegroundColor Yellow; $problems | ForEach-Object { Write-Host "   - $_" } }
else { Write-Host "Done. Line Pulse on IIS: http://192.168.2.111:$Port/ems-dashboard/frontend/dist/  (Apache on 8080 keeps running)" -ForegroundColor Green }
