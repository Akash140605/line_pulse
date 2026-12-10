<?php
/**
 * HVIR (electrical safety test) database — the admin's HVIR page (api/hvir.php) reads it, READ ONLY.
 * Copy this file to config/hvir.php on the server and fill the SQL login there (config/hvir.php is never in git).
 * user = '' and password = '' → Windows login of the web server (works only if that account may read the database).
 */
return [
    'server'   => '192.168.2.97',          // the HVIR PC's SQL Server (SSMS: 192.168.2.97, SQL Server 11.0)
    'database' => 'DB_SafetyAnalyzer',
    'table'    => 'dbo.tbl_TestResult',
    'user'     => '',                      // a SQL login that can only READ this database (db_datareader)
    'password' => '',
];
