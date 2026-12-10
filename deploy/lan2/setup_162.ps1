# Dixon MES - second server on 192.168.2.162 (10-12-2026)
# Run ON 192.168.2.162, in PowerShell "Run as Administrator", AFTER the folder C:\xampp\htdocs\ems-dashboard was copied from .111:
#   powershell -ExecutionPolicy Bypass -File C:\xampp\htdocs\ems-dashboard\deploy\lan2\setup_162.ps1
#
# What it does (nothing on a line database - those are only READ by the backup copy):
#   1. checks PHP (pdo_sqlsrv) and the ODBC driver
#   2. SQL Server of this PC: SQL logins allowed (mixed mode), TCP port 1433 on, service restarted
#   3. database EMS_LinePulse_App (the shared settings / entries) + SQL login linepulse_app (owner of that database only)
#   4. the web server's account may create the backup databases EMS_Backup_Line1..4 (dbcreator)
#   5. Windows firewall: 1433 only from 192.168.2.111, 8080 from the plant network
#   6. Apache listens on 8080 (as .111)
#   7. config\appdb.php of this PC (the password you type stays in that file on this PC only)
#   8. scheduled task "Dixon MES backup sync" every 1 minute (all 4 lines, new scans only)
# The password is typed by you here; it is never shown, logged or sent anywhere.

param(
  [string]$Root  = 'C:\xampp\htdocs\ems-dashboard',
  [string]$Xampp = 'C:\xampp',
  [string]$Peer  = '192.168.2.111',
  [string]$Login = 'linepulse_app',
  [string]$Db    = 'EMS_LinePulse_App'
)
$ErrorActionPreference = 'Stop'
function Step($t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Ok($t)   { Write-Host "   OK  $t" -ForegroundColor Green }
function Warn($t) { Write-Host "   !!  $t" -ForegroundColor Yellow }

$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host 'Run this in PowerShell "Run as Administrator".' -ForegroundColor Red; exit 1 }

Step 'Folder'
if (-not (Test-Path "$Root\backend\lib\store.php")) { Write-Host "Not found: $Root - copy the folder from .111 first." -ForegroundColor Red; exit 1 }
if (Test-Path "$Root\backend\config\db.php") { Ok 'line connection file is there (config\db.php)' } else { Warn 'config\db.php missing - copy it from .111 (the line backup needs it)' }
$php = "$Xampp\php\php.exe"
if (-not (Test-Path $php)) { Write-Host "PHP not found at $php" -ForegroundColor Red; exit 1 }

Step 'PHP + ODBC driver'
$mods = & $php -m 2>$null
if ($mods -match 'pdo_sqlsrv') { Ok 'pdo_sqlsrv loaded' } else { Warn "pdo_sqlsrv NOT loaded - copy php_pdo_sqlsrv*.dll / php_sqlsrv*.dll from .111 ($Xampp\php\ext) and the same extension= lines into $Xampp\php\php.ini, then run this again"; exit 1 }
$odbc = Get-OdbcDriver -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'ODBC Driver 1* for SQL Server' }
if ($odbc) { Ok ($odbc.Name | Select-Object -First 1) } else { Warn 'ODBC Driver 17/18 for SQL Server not found - install it (same as on .111)'; exit 1 }

Step 'SQL Server of this PC'
$names = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\Instance Names\SQL' -ErrorAction SilentlyContinue
if (-not $names) { Write-Host 'No SQL Server instance found on this PC.' -ForegroundColor Red; exit 1 }
$inst = @($names.PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' })
$pick = $inst | Where-Object { $_.Name -eq 'MSSQLSERVER' } | Select-Object -First 1
if (-not $pick) { $pick = $inst | Select-Object -First 1 }
$instName = $pick.Name; $instId = $pick.Value
$svc = if ($instName -eq 'MSSQLSERVER') { 'MSSQLSERVER' } else { "MSSQL`$$instName" }
$local = if ($instName -eq 'MSSQLSERVER') { 'localhost' } else { "localhost\$instName" }
Ok "instance $instName ($instId), service $svc"

$base = "HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\$instId\MSSQLServer"
$restart = $false
if ((Get-ItemProperty $base).LoginMode -ne 2) { Set-ItemProperty $base -Name LoginMode -Value 2; $restart = $true; Ok 'SQL logins allowed (mixed mode)' } else { Ok 'mixed mode already on' }
$tcp = "$base\SuperSocketNetLib\Tcp"
if ((Get-ItemProperty $tcp).Enabled -ne 1) { Set-ItemProperty $tcp -Name Enabled -Value 1; $restart = $true }
$ipall = "$tcp\IPAll"
if ((Get-ItemProperty $ipall).TcpPort -ne '1433' -or (Get-ItemProperty $ipall).TcpDynamicPorts -ne '') { Set-ItemProperty $ipall -Name TcpPort -Value '1433'; Set-ItemProperty $ipall -Name TcpDynamicPorts -Value ''; $restart = $true }
Ok 'TCP on, port 1433'
if ($restart) { Write-Host '   restarting SQL Server ...'; Restart-Service -Name $svc -Force; Start-Sleep 5; Ok 'SQL Server restarted' }

Step 'Password of the SQL login'
Write-Host "   Type a password for the SQL login '$Login' (at least 8 characters, letters + digits + a sign)."
Write-Host '   You will type the SAME password once more on .111 (set_appdb_111.ps1). Keep it safe.'
do {
  $p1 = Read-Host '   Password' -AsSecureString
  $p2 = Read-Host '   Again' -AsSecureString
  $a = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p1))
  $b = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p2))
  if ($a -ne $b) { Warn 'not the same - again' } elseif ($a.Length -lt 8) { Warn 'too short - again' }
} while ($a -ne $b -or $a.Length -lt 8)
$pw = $a; $a = $null; $b = $null

function Sql($text, $database = 'master') {
  $cn = New-Object System.Data.SqlClient.SqlConnection "Server=$local;Database=$database;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=15"
  $cn.Open(); try { $cmd = $cn.CreateCommand(); $cmd.CommandTimeout = 120; $cmd.CommandText = $text; [void]$cmd.ExecuteNonQuery() } finally { $cn.Close() }
}
$pwSql = $pw.Replace("'", "''")

Step "Database $Db + login $Login"
Sql "IF DB_ID(N'$Db') IS NULL CREATE DATABASE [$Db]"
Sql "IF SUSER_ID(N'$Login') IS NULL CREATE LOGIN [$Login] WITH PASSWORD = N'$pwSql', CHECK_EXPIRATION = OFF ELSE ALTER LOGIN [$Login] WITH PASSWORD = N'$pwSql'"
Sql "IF USER_ID(N'$Login') IS NULL CREATE USER [$Login] FOR LOGIN [$Login]; ALTER ROLE db_owner ADD MEMBER [$Login];" $Db
Ok "$Login owns $Db only"

Step 'Web server account -> may create the backup databases'
$ap = Get-CimInstance Win32_Service | Where-Object { $_.Name -like 'Apache*' } | Select-Object -First 1
if ($ap) {
  $acct = if ($ap.StartName -eq 'LocalSystem') { 'NT AUTHORITY\SYSTEM' } else { $ap.StartName }
  Ok "Apache service $($ap.Name) runs as $acct"
} else { $acct = 'NT AUTHORITY\SYSTEM'; Warn 'Apache is not installed as a Windows service - install it as a service in the XAMPP Control Panel (as on .111), then run this again'; }
Sql "IF SUSER_ID(N'$acct') IS NULL CREATE LOGIN [$acct] FROM WINDOWS; ALTER SERVER ROLE dbcreator ADD MEMBER [$acct];"
Ok "$acct may create EMS_Backup_Line1..4"

Step 'Firewall'
if (-not (Get-NetFirewallRule -DisplayName 'Dixon MES SQL from .111' -ErrorAction SilentlyContinue)) { New-NetFirewallRule -DisplayName 'Dixon MES SQL from .111' -Direction Inbound -Protocol TCP -LocalPort 1433 -RemoteAddress $Peer -Action Allow | Out-Null }
if (-not (Get-NetFirewallRule -DisplayName 'Dixon MES web 8080' -ErrorAction SilentlyContinue)) { New-NetFirewallRule -DisplayName 'Dixon MES web 8080' -Direction Inbound -Protocol TCP -LocalPort 8080 -RemoteAddress LocalSubnet -Action Allow | Out-Null }
Ok "1433 from $Peer only - 8080 from the plant network"

Step 'Apache on 8080'
$conf = "$Xampp\apache\conf\httpd.conf"
if (Select-String -Path $conf -Pattern '^\s*Listen\s+(\S*:)?8080\s*$' -Quiet) { Ok 'already listens on 8080' } else {
  Copy-Item $conf "$conf.before_8080_$(Get-Date -Format yyyyMMdd_HHmmss)"
  Add-Content $conf "`r`n# Dixon MES (10-12-2026): the same port as 192.168.2.111`r`nListen 8080"
  Ok 'Listen 8080 added (httpd.conf copy kept beside it)'
}

Step 'config\appdb.php of this PC'
$esc = $pw.Replace('\', '\\').Replace("'", "\'")
$cfg = "<?php`r`n// written by deploy\lan2\setup_162.ps1 on $(Get-Date -Format 'yyyy-MM-dd HH:mm') - holds a password: never copy it into git`r`nreturn ['server' => '127.0.0.1,1433', 'database' => '$Db', 'user' => '$Login', 'password' => '$esc', 'shared' => true, 'mirror' => '127.0.0.1,1433'];`r`n"
[IO.File]::WriteAllText("$Root\backend\config\appdb.php", $cfg, (New-Object Text.UTF8Encoding $false))
$pw = $null; $pwSql = $null; $esc = $null; $cfg = $null
Ok 'written'
# saves copied from .111 that waited for SQL Server must not be pushed from here (they are .111's, and .111 copies them itself)
$data = "$Root\backend\data"
$pend = @(Get-ChildItem "$data\*.pending" -ErrorAction SilentlyContinue)
if ($pend.Count) { $to = "$Root\_to_delete\pending_copied_from_111"; New-Item -ItemType Directory -Force $to | Out-Null; $pend | Move-Item -Destination $to -Force; Ok "$($pend.Count) copied .pending marks moved to _to_delete" }

Step 'Restart Apache'
if ($ap) { Restart-Service -Name $ap.Name -Force; Start-Sleep 3; Ok 'restarted' }

Step 'Scheduled task: line backup every minute'
$tr = "$Xampp\php\php-win.exe $Root\backend\admin\backup_sync_run.php"   # paths without spaces: no inner quotes (PowerShell 5 passes them badly)
schtasks /create /tn 'Dixon MES backup sync' /sc minute /mo 1 /tr $tr /ru SYSTEM /rl HIGHEST /f | Out-Null
Ok 'task "Dixon MES backup sync" every 1 minute (first run copies all old scans - can take some hours, the screens work meanwhile)'

Step 'Check'
$chk = & $php -r "require '$($Root.Replace('\','/'))/backend/lib/store.php'; `$i = appdb_info(); echo (`$i['store'] ?? '?') . ' | ' . (`$i['database'] ?? (`$i['note'] ?? '')) . ' | stores ' . count(`$i['stores'] ?? []);"
Write-Host "   settings database: $chk"
try { $v = Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:8080/ems-dashboard/frontend/dist/version.json' -TimeoutSec 10; Ok "web: $($v.Content)" } catch { Warn "web on 8080 does not answer yet: $($_.Exception.Message)" }

Write-Host ''
Write-Host 'NEXT - on 192.168.2.111 (do it now, before anyone uses .162):' -ForegroundColor Cyan
Write-Host '   powershell -ExecutionPolicy Bypass -File C:\xampp\htdocs\ems-dashboard\deploy\lan2\set_appdb_111.ps1'
Write-Host '   (type the SAME password) - it copies all entries / settings of .111 into this PC''s database and switches .111 to it.'
