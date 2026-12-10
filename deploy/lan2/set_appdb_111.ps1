# Dixon MES - switch 192.168.2.111 to the shared settings database on 192.168.2.162 (10-12-2026)
# Run ON 192.168.2.111 AFTER setup_162.ps1 finished on .162 (no administrator needed):
#   powershell -ExecutionPolicy Bypass -File C:\xampp\htdocs\ems-dashboard\deploy\lan2\set_appdb_111.ps1
#
#   1. checks that .162 answers on 1433
#   2. shows which stores (entries, reasons, RCA, model master, users, screen setup ...) will be copied - nothing written yet
#   3. after you type YES: writes config\appdb.php (the password stays in that file on this PC) and copies every store of
#      this PC's database into the shared database on .162 (the copy there is replaced; its earlier version stays in its history)
# From then on both servers read and write the same database. The line databases are not touched.
# Back to this PC's own database: move backend\config\appdb.php into _to_delete (entries made in between stay on .162).

param(
  [string]$Root   = 'C:\xampp\htdocs\ems-dashboard',
  [string]$Xampp  = 'C:\xampp',
  [string]$Server = '192.168.2.162',
  [string]$Login  = 'linepulse_app',
  [string]$Db     = 'EMS_LinePulse_App'
)
$ErrorActionPreference = 'Stop'
function Step($t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Ok($t)   { Write-Host "   OK  $t" -ForegroundColor Green }
$php = "$Xampp\php\php.exe"
$cfgFile = "$Root\backend\config\appdb.php"

Step "Is $Server reachable on 1433?"
$t = Test-NetConnection -ComputerName $Server -Port 1433 -WarningAction SilentlyContinue
if (-not $t.TcpTestSucceeded) { Write-Host "   $Server`:1433 does not answer - run setup_162.ps1 on .162 first (firewall / TCP)." -ForegroundColor Red; exit 1 }
Ok 'answers'

Step 'Password'
$p1 = Read-Host "   Password of the SQL login '$Login' (the one typed on .162)" -AsSecureString
$pw = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p1))

# login check before anything is changed on this PC
try {
  $sb = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
  $sb['Data Source'] = "$Server,1433"; $sb['Initial Catalog'] = $Db; $sb['User ID'] = $Login; $sb['Password'] = $pw; $sb['TrustServerCertificate'] = $true; $sb['Connect Timeout'] = 10
  $cn = New-Object System.Data.SqlClient.SqlConnection $sb.ConnectionString; $sb = $null
  $cn.Open(); $cn.Close(); Ok "login to $Db on $Server works"
} catch { Write-Host "   login failed: $($_.Exception.Message)" -ForegroundColor Red; exit 1 }

# the config text (written to the file only after YES)
$esc = $pw.Replace('\', '\\').Replace("'", "\'")
$cfg = "<?php`r`n// written by deploy\lan2\set_appdb_111.ps1 on $(Get-Date -Format 'yyyy-MM-dd HH:mm') - holds a password: never copy it into git`r`nreturn ['server' => '$Server,1433', 'database' => '$Db', 'user' => '$Login', 'password' => '$esc', 'shared' => true];`r`n"
$esc = $null
$utf8 = New-Object Text.UTF8Encoding $false

Step 'What will be copied (nothing written yet)'
if (Test-Path $cfgFile) { Write-Host "   $cfgFile already exists - it will be replaced." -ForegroundColor Yellow }
# the dry run gets the login through this window's environment only (no file with the password yet)
$env:LP_APPDB_PW = $pw; $pw = $null
& $php -r "`$GLOBALS['EMS_APPDB_CFG_ARRAY'] = ['server' => '$Server,1433', 'database' => '$Db', 'user' => '$Login', 'password' => (string)getenv('LP_APPDB_PW'), 'shared' => true]; `$_SERVER['SCRIPT_FILENAME'] = ''; require '$($Root.Replace('\','/'))/backend/admin/appdb_move.php'; [`$ok, `$l] = appdb_move(false); echo implode(PHP_EOL, `$l), PHP_EOL;"
Remove-Item Env:\LP_APPDB_PW

Write-Host ''
$go = Read-Host '   Switch this PC to the shared database on .162 and copy the stores above? Type YES'
if ($go -ne 'YES') { $cfg = $null; Write-Host '   Nothing changed.'; exit 0 }

Step 'Switch + copy'
[IO.File]::WriteAllText($cfgFile, $cfg, $utf8); $cfg = $null
& $php "$Root\backend\admin\appdb_move.php" --go
if ($LASTEXITCODE -ne 0) { Write-Host '   The copy did not finish - tell Claude what it printed. (config\appdb.php is in place; a store not copied is copied from this PC''s JSON file the first time it is opened.)' -ForegroundColor Yellow; exit 1 }

Step 'Check'
$chk = & $php -r "require '$($Root.Replace('\','/'))/backend/lib/store.php'; `$i = appdb_info(); echo (`$i['store'] ?? '?') . ' | ' . (`$i['database'] ?? (`$i['note'] ?? '')) . ' | shared ' . json_encode(`$i['shared'] ?? null) . ' | stores ' . count(`$i['stores'] ?? []);"
Write-Host "   settings database: $chk"

Write-Host ''
Write-Host 'Done. Both servers now use the database on .162:' -ForegroundColor Green
Write-Host '   http://192.168.2.111:8080/ems-dashboard/frontend/dist/   and   http://192.168.2.162:8080/ems-dashboard/frontend/dist/'
Write-Host ''
Write-Host 'Line backup every minute on this PC too (needs "Run as Administrator", once):' -ForegroundColor Cyan
Write-Host "   schtasks /create /tn `"Dixon MES backup sync`" /sc minute /mo 1 /tr `"$Xampp\php\php-win.exe $Root\backend\admin\backup_sync_run.php`" /ru SYSTEM /rl HIGHEST /f"
