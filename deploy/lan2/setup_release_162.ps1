# Dixon MES - automatic updates of the host 192.168.2.162 from the development server 192.168.2.111 (10-12-2026)
# Run ON 192.168.2.162 in PowerShell "Run as Administrator":
#   powershell -ExecutionPolicy Bypass -File C:\xampp\htdocs\ems-dashboard\deploy\lan2\setup_release_162.ps1
# It asks for the release key (Dixon MES on .111 -> Versions -> "Release key" -> Show), writes config\release.php on
# this PC (never published), and makes the scheduled task "Dixon MES update" (every 2 minutes, as SYSTEM) that runs
# backend\admin\release_pull.php: it takes each version published on .111 - only the files that differ, checked, with
# the replaced files kept in _to_delete\release_backup. Password files, the data folder and the databases are never changed.

param(
  [string]$Root   = 'C:\xampp\htdocs\ems-dashboard',
  [string]$Xampp  = 'C:\xampp',
  [string]$Source = 'http://192.168.2.111:8080/ems-dashboard/backend/api/release.php'
)
$ErrorActionPreference = 'Stop'
function Ok($t) { Write-Host "   OK  $t" -ForegroundColor Green }
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host 'Run this in PowerShell "Run as Administrator".' -ForegroundColor Red; exit 1 }
if (-not (Test-Path "$Root\backend\admin\release_pull.php")) { Write-Host "release_pull.php not found in $Root - copy the new files first." -ForegroundColor Red; exit 1 }

$k = Read-Host 'Release key (from .111: Versions -> Release key -> Show)' -AsSecureString
$key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($k)).Trim()
if ($key -notmatch '^[a-f0-9]{40,64}$') { Write-Host 'That is not a release key (48 letters / digits).' -ForegroundColor Red; exit 1 }
$cfg = "<?php`r`n// written by deploy\lan2\setup_release_162.ps1 on $(Get-Date -Format 'yyyy-MM-dd HH:mm') - the release key: never copy into git`r`nreturn ['source' => '$Source', 'key' => '$key'];`r`n"
[IO.File]::WriteAllText("$Root\backend\config\release.php", $cfg, (New-Object Text.UTF8Encoding $false))
$key = $null; $cfg = $null
Ok 'config\release.php written'

$tr = "$Xampp\php\php-win.exe $Root\backend\admin\release_pull.php"
schtasks /create /tn 'Dixon MES update' /sc minute /mo 2 /tr $tr /ru SYSTEM /rl HIGHEST /f | Out-Null
Ok 'task "Dixon MES update" every 2 minutes'

Write-Host ''
Write-Host 'What the next update would change:' -ForegroundColor Cyan
& "$Xampp\php\php.exe" "$Root\backend\admin\release_pull.php" --check
Write-Host ''
Write-Host 'The task applies it within 2 minutes. To do it now:  schtasks /run /tn "Dixon MES update"' -ForegroundColor Cyan
