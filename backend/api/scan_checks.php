<?php
/**
 * GET /api/scan_checks.php?line=N&start=YYYY-MM-DD&end=YYYY-MM-DD[&recent=300]
 *
 * Scan checks of one line (05-12-2026): the scans the line's scanner refused (wrong part / component, carton mismatch,
 * serial twice, wrong barcode, HVIR not tested — Tab_FalseScan) and the good scans with their serial and carton linked
 * (ScanStatus) — for the poka-yoke and traceability KPIs. READ ONLY (SELECTs on the line database, lib/scanchecks.php).
 */
require_once __DIR__ . '/../lib/auth.php';
auth_guard();   // login check (see lib/auth.php)
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../lib/cache.php';
require_once __DIR__ . '/../lib/scanid.php';
require_once __DIR__ . '/../lib/scanchecks.php';

json_headers();
$line = (int)($_GET['line'] ?? 1);
$start = (string)($_GET['start'] ?? ''); $end = (string)($_GET['end'] ?? '');
$recentN = max(0, min(1000, (int)($_GET['recent'] ?? 300)));
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $start) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $end) || $end < $start) { http_response_code(400); echo json_encode(['error' => 'start and end must be YYYY-MM-DD']); exit; }
if ((strtotime($end) - strtotime($start)) / 86400 > 92) { http_response_code(400); echo json_encode(['error' => 'At most 92 days at a time.']); exit; }
if (!auth_line_ok($line)) { http_response_code(403); echo json_encode(['error' => 'This login may not see this line.']); exit; }

cache_or_capture(60, false);   // a finished period longer (lib/cache.php); an error is not kept
try {
    $pdo = get_db();
    if (defined('PDO::SQLSRV_ATTR_QUERY_TIMEOUT')) $pdo->setAttribute(PDO::SQLSRV_ATTR_QUERY_TIMEOUT, 25);
    $p = [':s' => $start, ':e' => $end];
    $st = $pdo->prepare(sc_false_sql()); $st->execute($p); $false = $st->fetchAll(PDO::FETCH_ASSOC);
    $recent = [];
    if ($recentN > 0) { $st = $pdo->prepare(sc_recent_sql($recentN)); $st->execute($p); $recent = $st->fetchAll(PDO::FETCH_ASSOC); }
    [$sql, $idP] = sc_scans_sql(with_scan_ids($pdo, ['startDate' => $start, 'endDate' => $end], (string)$line));
    $st = $pdo->prepare($sql); $st->execute($p + $idP); $scans = $st->fetch(PDO::FETCH_ASSOC) ?: [];
    $models = [];
    $q = sc_models_sql(array_merge(array_column($false, 'mm'), array_column($recent, 'mm')));
    if ($q !== '') foreach ($pdo->query($q)->fetchAll(PDO::FETCH_ASSOC) as $m) $models[(int)$m['mm']] = trim((string)$m['model']);
    echo json_encode(sc_shape($line, $false, $scans, $models, $recent), JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(503);
    echo json_encode(['error' => 'Line ' . $line . ' did not answer: ' . substr(preg_replace('/\s+/', ' ', $e->getMessage()), 0, 160)], JSON_UNESCAPED_UNICODE);
}
