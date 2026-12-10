<?php
/**
 * scanstation.php (10-12-2026, plant: "scanning wala software … admin se access de dena, design wese hi … test mode me
 * bna do, abhi live me mt change krna") — the web Scan Station (the Dixon Scan Station desktop program on a Dixon MES page).
 *
 * TEST MODE ONLY: packed pieces, rejected scans and models / companies added in TEST go to the TEST database
 * (lib/scantest.php: ScanTest_* tables of the software's own settings database). The line database is only READ:
 * its models and companies, the duplicate check of a serial, and the "line database (read only)" report.
 * There is no LIVE mode in this file — nothing here writes to a line database.
 *
 * Who: the admin, and a management login the admin gave the page "Scan station" (Setup → Users).
 *  GET  ?line=N&what=models                       → { models, companies, source, at, mode: 'TEST' }
 *  GET  ?line=N&what=today[&day=YYYY-MM-DD]        → { packed, rejected, byModel, recent, last }
 *  GET  ?line=N&what=report&from&to&src=test|line  → { src, pieces: [[d,h,mmId,model,n,first,last]], rejects: [[d,mmId,msg,n]] }
 *  POST { action:'check',  line, product }                         → { dup, where, liveError }
 *  POST { action:'piece',  line, mmId, component, product, cartons, station } → { ok, scanId } (all rules checked again)
 *  POST { action:'reject', line, mmId, barcode, error, station }   → { ok }   (error: one of the line software's texts)
 *  POST { action:'model',  line, model }   (admin)  → { ok, mmId, warnings }   added / changed in TEST only
 *  POST { action:'company', line, company } (admin) → { ok, companyId }        added / changed in TEST only
 */
declare(strict_types=1);
ini_set('display_errors', '0');
@set_time_limit(90);
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/ui.php';
require_once __DIR__ . '/../lib/scantest.php';
require_once __DIR__ . '/../lib/scanid.php';
require_once __DIR__ . '/../config/db.php';   // the line databases: read only here

$isAdmin = !$me || ($me['role'] ?? '') === 'admin';
if (!$isAdmin) {
    $own = array_values(array_map('strval', (array)($me['pages'] ?? [])));
    if (!$own) $own = array_values(array_map(fn($p) => (string)$p['id'], array_filter(ui_clean(store_read('ui_settings'))['management']['pages'] ?? [], fn($p) => !empty($p['on']))));
    if (($me['role'] ?? '') !== 'management' || !in_array('scanst', $own, true)) auth_fail(403, 'This login may not use the Scan station (Setup → Users: give it the page "Scan station").');
}
$who = (string)($me['display'] ?? $me['user'] ?? 'cli');

/** the line database of line $n (read only here) */
function ss_line_db(int $n): PDO
{
    $_GET['line'] = (string)$n;
    $pdo = get_db();
    if (defined('PDO::SQLSRV_ATTR_QUERY_TIMEOUT')) $pdo->setAttribute(PDO::SQLSRV_ATTR_QUERY_TIMEOUT, 20);
    return $pdo;
}
function ss_line(int $n): int { if ($n < 1 || $n > 4) store_fail(400, 'line must be 1–4'); if (!auth_line_ok($n)) store_fail(403, "This login cannot use Line $n."); return $n; }
function ss_err(Throwable $e): string { return mb_substr(preg_replace('/\s+/', ' ', preg_replace('/(pwd|password)=[^;]*/i', '$1=***', $e->getMessage())), 0, 160); }

/** the line's models and companies (one SELECT, kept 5 minutes; the last copy when the line does not answer) */
function ss_line_master(int $line): array
{
    $f = store_dir() . "/scantest/master_line$line.json";
    $old = is_file($f) ? json_decode((string)file_get_contents($f), true) : null;
    if (is_array($old) && time() - (int)@filemtime($f) < 300) return $old + ['source' => 'line database'];
    try {
        $pdo = ss_line_db($line);
        $rows = $pdo->query("SELECT m.MMId, ISNULL(m.CompanyId, 0) AS CompanyId, ISNULL(c.CompanyTitle, '') AS Company, ISNULL(m.Model, '') AS Model, ISNULL(m.ModelCode, '') AS ModelCode,
                m.BarcodeLength, m.CartanBarcodeLength, m.NProduct, m.NCarton, m.VStartIndex, m.VEndIndex, m.BlockStatus AS MB, c.BlockStatus AS CB, c.AllowPanelScan
            FROM dbo.Tab_ModelMaster m LEFT JOIN dbo.Tab_CompanyMaster c ON c.CompanyId = m.CompanyId")->fetchAll(PDO::FETCH_ASSOC);
        $cos = $pdo->query('SELECT CompanyId, ISNULL(CompanyTitle, \'\') AS Title, AllowPanelScan, BlockStatus FROM dbo.Tab_CompanyMaster')->fetchAll(PDO::FETCH_ASSOC);
        $b = fn($v) => $v !== null && (string)$v !== '' && (int)$v === 1;
        $out = ['models' => array_map(fn($r) => sr_model(['mmId' => $r['MMId'], 'companyId' => $r['CompanyId'], 'company' => $r['Company'], 'model' => $r['Model'], 'code' => $r['ModelCode'],
                    'len' => $r['BarcodeLength'], 'clen' => $r['CartanBarcodeLength'], 'np' => $r['NProduct'] ?? 1, 'nc' => $r['NCarton'] ?? 1, 'vs' => $r['VStartIndex'], 've' => $r['VEndIndex'],
                    'mBlocked' => $b($r['MB']), 'cBlocked' => $b($r['CB']), 'panel' => $r['AllowPanelScan'] === null || (int)$r['AllowPanelScan'] === 1]), $rows),
                'companies' => array_map(fn($c) => ['companyId' => (int)$c['CompanyId'], 'title' => trim((string)$c['Title']), 'panel' => $c['AllowPanelScan'] === null || (int)$c['AllowPanelScan'] === 1, 'blocked' => $b($c['BlockStatus'])], $cos),
                'at' => st_now()];
        if (!is_dir(dirname($f))) @mkdir(dirname($f), 0775, true);
        @file_put_contents($f, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
        return $out + ['source' => 'line database'];
    } catch (Throwable $e) {
        if (is_array($old)) return $old + ['source' => 'saved copy (the line did not answer: ' . ss_err($e) . ')'];
        throw $e;
    }
}

/** the line's models with the TEST changes on top */
function ss_models(int $line): array
{
    $lm = ss_line_master($line);
    [$models, $companies] = st_merge($lm['models'], $lm['companies'], st_master(st_db(), $line));
    return ['models' => $models, 'companies' => $companies, 'source' => $lm['source'], 'at' => $lm['at']];
}
function ss_model(int $line, int $mmId): array
{
    foreach (ss_models($line)['models'] as $m) if ($m['mmId'] === $mmId) return $m;
    store_fail(404, "Model $mmId is not on Line $line.");
}

/** packed before: in TEST, or on the line (read only) → [dup, where, liveError] */
function ss_dup(int $line, string $p): array
{
    if (st_dup_test(st_db(), $line, $p)) return [true, 'test', ''];
    try {
        $st = ss_line_db($line)->prepare('SELECT TOP 1 1 FROM dbo.ScanStatus WHERE ProductBarcode = ?');
        $st->execute([$p]);
        return [(bool)$st->fetchColumn(), 'line', ''];
    } catch (Throwable $e) { return [false, '', ss_err($e)]; }
}

$m = $_SERVER['REQUEST_METHOD'] ?? 'GET';
try {
    if ($m === 'GET') {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        $line = ss_line((int)($_GET['line'] ?? 0));
        $what = (string)($_GET['what'] ?? 'models');
        if ($what === 'models') { echo json_encode(ss_models($line) + ['mode' => 'TEST', 'db' => st_sqlite(st_db()) ? 'this PC (SQLite file)' : 'settings database'], JSON_UNESCAPED_UNICODE); exit; }
        $ymd = '/^\d{4}-\d{2}-\d{2}$/';
        if ($what === 'today') {
            $day = (string)($_GET['day'] ?? substr(st_now(), 0, 10));
            if (!preg_match($ymd, $day)) store_fail(400, 'day must be YYYY-MM-DD');
            echo json_encode(st_today(st_db(), $line, $day) + ['day' => $day], JSON_UNESCAPED_UNICODE); exit;
        }
        if ($what === 'report') {
            $from = (string)($_GET['from'] ?? ''); $to = (string)($_GET['to'] ?? '');
            if (!preg_match($ymd, $from) || !preg_match($ymd, $to) || $from > $to) store_fail(400, 'from / to must be YYYY-MM-DD, from not after to');
            if ((strtotime($to) - strtotime($from)) / 86400 > 366) store_fail(400, 'The period can be at most 366 days.');
            $src = ($_GET['src'] ?? 'test') === 'line' ? 'line' : 'test';
            $t0 = microtime(true);
            if ($src === 'test') $out = st_report_rows(st_db(), $line, $from, $to);
            else {   // the line database, read only (good scans: Status not FALSE, as the dashboard counts them)
                $pdo = ss_line_db($line);
                $range = with_scan_ids($pdo, ['startDate' => $from, 'endDate' => $to], (string)$line);
                [$idSql, $idP] = scan_id_sql($range);
                $st = $pdo->prepare("SELECT CONVERT(char(10), s.ScanDate, 23) AS d, DATEPART(hour, s.ScanDate) AS h, s.MMId AS mmId, MAX(ISNULL(m.Model, '')) AS model, COUNT(*) AS n,
                        CONVERT(char(19), MIN(s.ScanDate), 120) AS first, CONVERT(char(19), MAX(s.ScanDate), 120) AS last
                    FROM dbo.ScanStatus s LEFT JOIN dbo.Tab_ModelMaster m ON m.MMId = s.MMId
                    WHERE (s.Status IS NULL OR LTRIM(RTRIM(UPPER(s.Status))) <> 'FALSE') AND s.ScanDate >= CAST(:s AS DATE) AND s.ScanDate < DATEADD(DAY, 1, CAST(:e AS DATE))$idSql
                    GROUP BY CONVERT(char(10), s.ScanDate, 23), DATEPART(hour, s.ScanDate), s.MMId");
                $st->execute([':s' => $from, ':e' => $to] + $idP);
                $p = $st->fetchAll(PDO::FETCH_ASSOC);
                $st = $pdo->prepare("SELECT CONVERT(char(10), f.ErrorDateTime, 23) AS d, f.MMId AS mmId, ISNULL(f.ErrorMessage, '') AS msg, COUNT(*) AS n FROM dbo.Tab_FalseScan f
                    WHERE f.ErrorDateTime >= CAST(:s AS DATE) AND f.ErrorDateTime < DATEADD(DAY, 1, CAST(:e AS DATE)) GROUP BY CONVERT(char(10), f.ErrorDateTime, 23), f.MMId, f.ErrorMessage");
                $st->execute([':s' => $from, ':e' => $to]);
                $r = $st->fetchAll(PDO::FETCH_ASSOC);
                $out = ['pieces' => array_map(fn($x) => [(string)$x['d'], (int)$x['h'], (int)$x['mmId'], trim((string)$x['model']), (int)$x['n'], (string)$x['first'], (string)$x['last']], $p),
                        'rejects' => array_map(fn($x) => [(string)$x['d'], (int)$x['mmId'], trim((string)$x['msg']), (int)$x['n']], $r)];
            }
            echo json_encode($out + ['src' => $src, 'from' => $from, 'to' => $to, 'sec' => round(microtime(true) - $t0, 1)], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE); exit;
        }
        store_fail(400, 'what must be models, today or report');
    }

    $body = store_begin();
    if ($body === null) store_fail(405, 'Only GET and POST');
    $action = (string)($body['action'] ?? '');
    $line = ss_line((int)($body['line'] ?? 0));
    $station = mb_substr(trim(strip_tags((string)($body['station'] ?? ''))), 0, 40) ?: 'Web';

    if ($action === 'check') {
        $p = sr_clean($body['product'] ?? '');
        if ($p === '') store_fail(400, 'product is needed');
        [$dup, $where, $err] = ss_dup($line, $p);
        echo json_encode(['dup' => $dup, 'where' => $where, 'liveError' => $err]); exit;
    }
    if ($action === 'piece') {
        $mdl = ss_model($line, (int)($body['mmId'] ?? 0));
        $comp = sr_clean($body['component'] ?? ''); $prod = sr_clean($body['product'] ?? '');
        $cartons = array_values(array_map('sr_clean', array_slice((array)($body['cartons'] ?? []), 0, SR_MAX_LABELS)));
        $liveErr = '';
        [$ok, $msg, $err] = sr_check_piece($mdl, $comp, $prod, $cartons, function ($p) use ($line, &$liveErr) { [$d, , $e] = ss_dup($line, $p); $liveErr = $e; return $d; });
        if (!$ok) {
            if ($err) st_save_reject(st_db(), $line, $mdl, $err === SR_ERR_DUPLICATE ? $prod : ($cartons ? end($cartons) : $prod), $err, $station, $who);
            echo json_encode(['ok' => false, 'error' => $err, 'message' => $msg], JSON_UNESCAPED_UNICODE); exit;
        }
        $id = st_save_piece(st_db(), $line, $mdl, $comp, $prod, $cartons, $station, $who);
        echo json_encode(['ok' => true, 'scanId' => $id, 'liveError' => $liveErr]); exit;
    }
    if ($action === 'reject') {
        $err = (string)($body['error'] ?? '');
        if (!in_array($err, SR_ERRORS, true)) store_fail(400, 'error must be one of the scanning rule texts');
        $mmId = (int)($body['mmId'] ?? 0);
        $mdl = $mmId > 0 ? ss_model($line, $mmId) : sr_model([]);
        st_save_reject(st_db(), $line, $mdl, sr_clean($body['barcode'] ?? ''), $err, $station, $who);
        echo json_encode(['ok' => true]); exit;
    }
    if ($action === 'model' || $action === 'company') {
        if (!$isAdmin) store_fail(403, 'Only the admin can add or change models and companies.');
        $all = ss_models($line);
        if ($action === 'company') {
            $c = (array)($body['company'] ?? []);
            $title = mb_substr(trim(strip_tags((string)($c['title'] ?? ''))), 0, 100);
            if ($title === '') store_fail(400, 'Enter the company name.');
            $id = (int)($c['companyId'] ?? 0);
            foreach ($all['companies'] as $o) if (strcasecmp($o['title'], $title) === 0 && $o['companyId'] !== $id) store_fail(400, "Company $title already exists.");
            if ($id <= 0) $id = st_next_id(array_map(fn($o) => $o['companyId'], $all['companies']));
            st_master_put(st_db(), $line, 'company', $id, ['title' => $title, 'panel' => !empty($c['panel']), 'blocked' => !empty($c['blocked'])], $who);
            echo json_encode(['ok' => true, 'companyId' => $id], JSON_UNESCAPED_UNICODE); exit;
        }
        $mdl = sr_model((array)($body['model'] ?? []));
        $mdl['model'] = mb_substr(strip_tags($mdl['model']), 0, 200); $mdl['code'] = mb_substr(strip_tags($mdl['code']), 0, 100);
        $new = $mdl['mmId'] <= 0;
        if ($new) $mdl['mmId'] = st_next_id(array_map(fn($o) => $o['mmId'], $all['models']));
        $v = sr_validate($mdl, $all['models']);
        if ($v['errors']) { echo json_encode(['ok' => false, 'errors' => $v['errors'], 'warnings' => $v['warnings']], JSON_UNESCAPED_UNICODE); exit; }
        $doc = $mdl; unset($doc['mmId'], $doc['company'], $doc['panel'], $doc['cBlocked']);   // the company's own settings stay with the company
        st_master_put(st_db(), $line, 'model', $mdl['mmId'], $doc, $who);
        echo json_encode(['ok' => true, 'mmId' => $mdl['mmId'], 'warnings' => $v['warnings']], JSON_UNESCAPED_UNICODE); exit;
    }
    store_fail(400, 'action must be check, piece, reject, model or company');
} catch (Throwable $e) {
    if (!headers_sent()) header('Content-Type: application/json; charset=utf-8');
    http_response_code(500);
    echo json_encode(['error' => 'Scan station: ' . ss_err($e)], JSON_UNESCAPED_UNICODE);
}
