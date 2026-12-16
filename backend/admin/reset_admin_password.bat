@echo off
REM Dixon MES: set a new password for a login (default: admin) — on the server PC only.
REM Usage: double-click (admin)  or  reset_admin_password.bat <login name>
setlocal
set LP_USER=%~1
if "%LP_USER%"=="" set LP_USER=admin
echo.
echo  Dixon MES - new password for login: %LP_USER%
echo  (at least 6 characters, with a letter and a digit)
echo.
for /f "usebackq delims=" %%P in (`powershell -NoProfile -Command "$a = Read-Host 'New password' -AsSecureString; $b = Read-Host 'Same password again' -AsSecureString; $x = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($a)); $y = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($b)); if ($x -ne $y) { 'MISMATCH' } else { $x }"`) do set LP_NEW_PASS=%%P
if "%LP_NEW_PASS%"=="MISMATCH" (
  echo.
  echo  The two passwords are not the same. Nothing changed.
  set LP_NEW_PASS=
  pause
  exit /b 1
)
"C:\xampp\php\php.exe" "%~dp0reset_admin_password.php" %LP_USER%
set LP_NEW_PASS=
echo.
pause
