<?php
/**
 * 10-12-2026: two web servers (192.168.2.111 and 192.168.2.162) with ONE settings database — the entries, loss reasons,
 * RCA, model master, users and the screen setup are the same on both, whichever one they are made on.
 * The setup scripts write config/appdb.php themselves (deploy/lan2). It holds a password: never in git, never sent.
 * No config/appdb.php → this PC's SQL Server with the Windows login (one server, as before).
 */
return [
    'server'   => '192.168.2.162,1433',   // the PC with the shared database (on .162 itself: '127.0.0.1,1433')
    'database' => 'EMS_LinePulse_App',
    'user'     => 'linepulse_app',        // SQL login made by setup_162.ps1 (owner of EMS_LinePulse_App only)
    'password' => '',
    'shared'   => true,                   // more than one web server: a store is checked against the database every 3 s
    'mirror'   => '',                     // optional: this PC's SQL Server for the line backup copies when 'localhost' does not reach it
                                          // ('localhost\SQLEXPRESS', '127.0.0.1,1433') — only this PC is allowed
];
