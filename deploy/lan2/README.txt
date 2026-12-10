Dixon MES on two servers - 192.168.2.111 and 192.168.2.162 (10-12-2026)
=========================================================================

What it gives
  * Both addresses show the same software:   http://192.168.2.111:8080/ems-dashboard/frontend/dist/
                                             http://192.168.2.162:8080/ems-dashboard/frontend/dist/
  * ONE settings database, EMS_LinePulse_App on .162: entries (OLE, quality, loss), loss reasons, RCA / CAPA, model master,
    line settings, users, screen setup. An entry made on either server shows on the other within 3 seconds.
  * The line backup (every scan of Line 1-4, all the old data) on BOTH PCs, refreshed every minute:
    EMS_Backup_Line1..4 in each PC's own SQL Server. If a line server stops, each PC keeps showing its copy.
  * The line databases are only READ (as today). Nothing is written to them.

Steps (in this order)
  1. Copy the folder C:\xampp\htdocs\ems-dashboard from .111 to the same place on .162 (with backend\config\db.php).
     .162 needs XAMPP like .111 (Apache installed as a Windows service, PHP with pdo_sqlsrv, ODBC Driver 17/18).
  2. On .162, PowerShell "Run as Administrator":
        powershell -ExecutionPolicy Bypass -File C:\xampp\htdocs\ems-dashboard\deploy\lan2\setup_162.ps1
     Type a new password for the SQL login linepulse_app when it asks (twice). Read the green OK lines.
  3. Right after, on .111 (normal PowerShell):
        powershell -ExecutionPolicy Bypass -File C:\xampp\htdocs\ems-dashboard\deploy\lan2\set_appdb_111.ps1
     Type the same password. It shows the list of stores, then type YES: .111 switches to the database on .162
     and copies all its data there.
  4. On .111, once, as Administrator - line backup every minute instead of every 5 (command printed at the end of step 3).

Good to know
  * The password is only in backend\config\appdb.php of each PC (never in git, never shown).
  * Photos / files attached to CAPA, avatars and the activity log stay on the PC where they were uploaded.
  * If .162 is off: .111 keeps working on its own copy of each store and saves into .162's database when it is back
    (the same way as when SQL Server stops today).
  * Back to one server: move .111's backend\config\appdb.php into _to_delete - .111 uses its own database again
    (entries made in between are only in .162's database).
  * The first backup run on .162 copies all old scans of 4 lines in small pieces - it can take some hours; the screens work meanwhile.
    Progress: backend\data\backup_sync.log on .162.
