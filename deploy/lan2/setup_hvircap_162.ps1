# Dixon MES - HVIR capture on the host 192.168.2.162 (11-12-2026)
# The HVIR tester writes each new test over the last one of the same panel code. This makes the scheduled task
# "Dixon MES HVIR capture" (every minute, as SYSTEM): it reads the tester's table every 10 s (SELECT only) and keeps a
# copy of every new or changed test in our settings database (dbo.HvirCapture). Run ON 192.168.2.162 as Administrator:
#   powershell -ExecutionPolicy Bypass -File C:\xampp\htdocs\ems-dashboard\deploy\lan2\setup_hvircap_162.ps1
# To stop it:  schtasks /delete /tn "Dixon MES HVIR capture" /f   (the HVIR page then reads the tester as before)
param(
  [string]$Root  = 'C:\xampp\htdocs\ems-dashboard',
  [string]$Xampp = 'C:\xampp'
)
$ErrorActionPreference = 'Stop'
function Ok($t) { Write-Host "   OK  $t" -ForegroundColor Green }
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host 'Run this in PowerShell "Run as Administrator".' -ForegroundColor Red; exit 1 }
if (-not (Test-Path "$Root\backend\admin\hvir_capture_run.php")) { Write-Host "hvir_capture_run.php not found - wait for the update task to bring the new version." -ForegroundColor Red; exit 1 }

Write-Host 'First look at the tester (copies the tests it has now):' -ForegroundColor Cyan
& "$Xampp\php\php.exe" "$Root\backend\admin\hvir_capture_run.php" --once
if ($LASTEXITCODE -ne 0) { Write-Host 'The first look failed - the task is not made.' -ForegroundColor Red; exit 1 }
Ok 'tester read, tests copied'

$tr = "$Xampp\php\php-win.exe $Root\backend\admin\hvir_capture_run.php"
schtasks /create /tn 'Dixon MES HVIR capture' /sc minute /mo 1 /tr $tr /ru SYSTEM /rl HIGHEST /f | Out-Null
schtasks /run /tn 'Dixon MES HVIR capture' | Out-Null
Ok 'task "Dixon MES HVIR capture" every minute (looks every 10 s)'
