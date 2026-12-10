<?php
/**
 * live_master.php (10-12-2026, plant: "admin ek page banao jahan live DB ka pura sab dikhe master sahit, export bhi,
 * analyse bhi") — the whole model table of ONE line database (dbo.Tab_ModelMaster, every column, blocked models too) with
 * the company name, for the admin's Live DB master page. READ ONLY: one SELECT; nothing is written to the line database.
 *
 * GET ?line=1..4  → { line, cols: [names], rows: [[values]], at }
 *   Binary columns are left out; text is cut at 200 characters. Cached 10 minutes.
 */
declare(strict_types=1);
ini_set('display_errors', '0');
@set_time_limit(120);
require_once __DIR__ . '/../lib/auth.php';
auth_guard('admin');
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../lib/cache.php';
json_headers();
cache_or_capture(600);
$pdo = get_db();

$st = $pdo->query('SELECT TOP 50000 m.*, c.CompanyTitle AS [_Company] FROM dbo.Tab_ModelMaster m LEFT JOIN dbo.Tab_CompanyMaster c ON c.CompanyId = m.CompanyId ORDER BY m.MMId');
$cols = []; $keep = [];
for ($i = 0, $n = $st->columnCount(); $i < $n; $i++) {
    $meta = $st->getColumnMeta($i) ?: [];
    $name = (string)($meta['name'] ?? "col$i");
    $type = strtolower((string)($meta['sqlsrv:decl_type'] ?? $meta['native_type'] ?? ''));
    if (preg_match('/binary|image|varbinary|timestamp|rowversion/', $type)) continue;   // pictures and row stamps: not shown
    $cols[] = $name; $keep[] = $i;
}
$rows = [];
while ($r = $st->fetch(PDO::FETCH_NUM)) {
    $o = [];
    foreach ($keep as $i) {
        $v = $r[$i];
        if (is_string($v)) { $v = trim($v); if (!mb_check_encoding($v, 'UTF-8')) $v = mb_convert_encoding($v, 'UTF-8', 'Windows-1252'); if (mb_strlen($v) > 200) $v = mb_substr($v, 0, 200) . '…'; }
        $o[] = $v;
    }
    $rows[] = $o;
}
echo json_encode(['line' => (int)($_GET['line'] ?? 1), 'cols' => $cols, 'rows' => $rows, 'at' => date('Y-m-d H:i:s')], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
