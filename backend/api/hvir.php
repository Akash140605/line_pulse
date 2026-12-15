<?php
/**
 * hvir.php (10-12-2026, plant: "ek alag tab banao HVIR ke naam se, unse link mat karna, admin pe dikhao, sab filter laga ke")
 * The electrical safety tests (Ground / IR / HV / Run / Leakage) of the HVIR tester's own database
 * (DB_SafetyAnalyzer.dbo.tbl_TestResult on 192.168.2.97) — a separate database, not linked to the line databases.
 * READ ONLY: SELECTs only. The connection is in config/hvir.php (copy of config/hvir.sample.php, never in git).
 *
 * GET (admin) ?from=YYYY-MM-DD&to=YYYY-MM-DD[&result=Pass|Fail][&line=2][&customer=D][&model=M][&fail=GT|IR|HV|RT|LC][&q=panel][&limit=2000]
 *   → { ok, cols, rows, total, summary: { total, pass, fail, byLine, byCustomer, byModel, byDay, byHour, byTest }, codeFmt, at }
 * POST (admin) { "action": "codeFmt", "codeFmt": "model" | "serial" } (10-12-2026, plant: "admin se option dena ki previous setting bhi kr payen")
 *   how the tester writes PanelCode: 'model' = the model only (as before) · 'serial' = MODEL-LINE-DDMMYY-SERIAL (one code per panel).
 *   Kept in the software's own store ('hvir_settings'); the HVIR database is never written.
 */
declare(strict_types=1);
ini_set('display_errors', '0');
@set_time_limit(90);
@ini_set('memory_limit', '1024M');   // 12-12-2026: the tester's history (1.8 million tests) on All dates
require_once __DIR__ . '/../lib/auth.php';
// 15-12-2026 (plant: "HVIR test jo hum le rahe hain woh dikha do" — KPI 21 for every login): GET for any login, but a
// login that is not the admin gets the summary only (no test rows); POST (settings) stays admin only
$me = auth_guard('view');
// the whole page (test rows too) for the admin and a login given the HVIR page or the KPI-only view; others the summary
$hvPages = (array)($me['pages'] ?? []);
$hvAdmin = (($me['role'] ?? 'admin') === 'admin') || in_array('hvir', $hvPages, true) || in_array('kpionly', $hvPages, true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
$body = store_begin();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($body !== null) {
    if (($body['action'] ?? '') !== 'codeFmt') store_fail(400, 'Unknown action');
    $fmtNew = in_array($body['codeFmt'] ?? '', ['model', 'serial'], true) ? $body['codeFmt'] : store_fail(400, 'codeFmt must be model or serial');
    $who = (string)($me['user'] ?? 'admin'); $now = ems_now();
    store_update('hvir_settings', fn(array $d) => ['codeFmt' => $fmtNew, 'updatedAt' => $now, 'updatedBy' => $who]);
    echo json_encode(['ok' => true, 'codeFmt' => $fmtNew]); exit;
}
$codeFmt = (store_read('hvir_settings')['codeFmt'] ?? '') === 'serial' ? 'serial' : 'model';

$cfgFile = __DIR__ . '/../config/hvir.php';
if (!is_file($cfgFile)) { echo json_encode(['ok' => false, 'setup' => true, 'error' => 'HVIR database not set up: copy backend/config/hvir.sample.php to backend/config/hvir.php on the server and fill the SQL login.', 'codeFmt' => $codeFmt]); exit; }
$C = require $cfgFile;
$server = (string)($C['server'] ?? ''); $db = (string)($C['database'] ?? ''); $table = (string)($C['table'] ?? 'dbo.tbl_TestResult');
if (!preg_match('/^[A-Za-z0-9_.\\\\-]+(,\d+)?$/', $server) || !preg_match('/^[A-Za-z0-9_]+$/', $db) || !preg_match('/^[A-Za-z0-9_]+\.[A-Za-z0-9_]+$/', $table)) { echo json_encode(['ok' => false, 'setup' => true, 'error' => 'config/hvir.php: server, database or table name is not valid']); exit; }
[$sch, $tb] = explode('.', $table);
$tq = "[$sch].[$tb]";

$day = fn($v, $d) => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : $d;
$today = date('Y-m-d');
$from = $day($_GET['from'] ?? '', $today); $to = $day($_GET['to'] ?? '', $from);
// 10-12-2026 (plant: "line 2 ka nahi aa raha"): all=1 → every date (a tester PC whose clock is wrong writes another year)
if (!empty($_GET['all'])) { $from = '1900-01-01'; $to = '2100-12-31'; }
if ($to < $from) [$from, $to] = [$to, $from];
$limit = max(1, min(20000, (int)($_GET['limit'] ?? 3000)));

// 11-12-2026 (plant: "tester same code pe rewrite karta hai"): our own copy of every test (lib/hvircap.php, dbo.HvirCapture in
// the settings database, filled every 10 s on .162) is read when it has tests; ?src=tester (or any failure) reads the tester's table
$connectTester = function () use ($C, $server, $db): PDO {
    $u = (string)($C['user'] ?? ''); $p = (string)($C['password'] ?? '');
    return new PDO("sqlsrv:Server=$server;Database=$db;TrustServerCertificate=true;LoginTimeout=8", $u !== '' ? $u : null, $u !== '' ? $p : null,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::SQLSRV_ATTR_QUERY_TIMEOUT => 60]);
};
require_once __DIR__ . '/../lib/hvircap.php';
// 11-12-2026 (plant: "scan karne par bhi nahi aa raha"): when the capture task has not looked for 30 s (stopped, or runs on
// the other server), this page load copies the tester's new tests itself first, so the page never shows a stale copy
if (($_GET['src'] ?? '') !== 'tester') {
    $capSt = @json_decode((string)@file_get_contents(store_dir() . '/hvir_capture_status.json'), true);
    $capAge = is_array($capSt) && !empty($capSt['at']) ? time() - (int)strtotime((string)$capSt['at']) : PHP_INT_MAX;
    // 12-12-2026: the capture task runs on .162 — its state is in the shared store; a page on the other server does not copy
    // the tester itself while that task is looking (it made every page load slow on .111)
    $taskSt = store_read('hvir_capture_task');
    $taskFresh = !empty($taskSt['ok']) && !empty($taskSt['at']) && abs(time() - (int)strtotime((string)$taskSt['at'])) < 150;
    if (!$taskFresh && ($capAge > 30 || empty($capSt['ok']))) {
        $lk = @fopen(store_dir() . '/hvir_capture.lock', 'c');
        if ($lk && flock($lk, LOCK_EX | LOCK_NB)) {
            try {
                require_once __DIR__ . '/../lib/appdb.php';
                $capApp = appdb(); $capSrc = $capApp && !hvcap_sqlite($capApp) ? hvcap_source() : null;
                if ($capApp && $capSrc) {
                    // 12-12-2026: the tester's whole history once (shared claim: one server / page load only), then the usual look
                    // 12-12-2026: started as its own process (admin/hvir_capture_run.php --once does the full copy), so this page answers at once
                    $php = realpath(__DIR__ . '/../../../../php/php.exe');
                    if (hvcap_full_pending() && $php && stripos(PHP_OS, 'WIN') === 0) {
                        @pclose(@popen('start "" /B "' . $php . '" "' . realpath(__DIR__ . '/../admin/hvir_capture_run.php') . '" --once > NUL 2>&1', 'r'));
                    } elseif (hvcap_full_pending() && hvcap_full_claim()) {
                        @set_time_limit(900); ignore_user_abort(true);
                        try { $rf = hvcap_run($capApp, $capSrc, true); hvcap_full_mark($rf); }
                        catch (Throwable $e) { hvcap_full_mark(null, preg_replace('/(PWD|Password)=[^;]*/i', '$1=***', $e->getMessage())); }
                        @set_time_limit(90);
                    }
                    $r = hvcap_run($capApp, $capSrc);
                    @file_put_contents(store_dir() . '/hvir_capture_status.json', json_encode(['ok' => true, 'at' => date('Y-m-d H:i:s'), 'host' => gethostname(), 'seen' => $r['seen'], 'ms' => $r['ms'], 'by' => 'page',
                        'lastNew' => $r['new'] ? date('Y-m-d H:i:s') : ($capSt['lastNew'] ?? ''), 'today' => (($capSt['day'] ?? '') === date('Y-m-d') ? (int)($capSt['today'] ?? 0) : 0) + $r['new'], 'day' => date('Y-m-d')]), LOCK_EX);
                }
            } catch (Throwable $e) { /* the page still reads what it can */ }
            flock($lk, LOCK_UN);
        }
        if ($lk) fclose($lk);
    }
}
$cap = ($_GET['src'] ?? '') === 'tester' ? null : hvcap_target();
$testerPdo = null;
if (!$cap) {
    try { $testerPdo = $connectTester(); }
    catch (Throwable $e) { echo json_encode(['ok' => false, 'error' => 'HVIR database not reachable: ' . preg_replace('/(PWD|Password)=[^;]*/i', '$1=***', $e->getMessage())], JSON_UNESCAPED_UNICODE); exit; }
}

// the filters (all parameters bound; the result columns are fixed names)
$where = ['TestDateTime >= CAST(:f AS DATE)', 'TestDateTime < DATEADD(DAY, 1, CAST(:t AS DATE))'];
$P = [':f' => $from, ':t' => $to];
$res = $_GET['result'] ?? '';
if ($res === 'Pass' || $res === 'Fail') { $where[] = 'LTRIM(RTRIM(FinalResult)) = :r'; $P[':r'] = $res; }
if (isset($_GET['line']) && $_GET['line'] !== '' && preg_match('/^\w{1,10}$/', (string)$_GET['line'])) { $where[] = 'CAST(AssyLine AS varchar(20)) = :l'; $P[':l'] = (string)$_GET['line']; }
// the model of a panel code: the part before the first '-' (MODEL-LINE-DDMMYY-SERIAL), the whole code when it has none
$modelSql = "LEFT(LTRIM(RTRIM(PanelCode)), CHARINDEX('-', LTRIM(RTRIM(PanelCode)) + '-') - 1)";
if (isset($_GET['model']) && $_GET['model'] !== '') { $where[] = "{MODEL} = :m"; $P[':m'] = mb_substr((string)$_GET['model'], 0, 40); }
if (isset($_GET['customer']) && $_GET['customer'] !== '') { $where[] = 'LTRIM(RTRIM(CustomerCode)) = :c'; $P[':c'] = mb_substr((string)$_GET['customer'], 0, 20); }
$tests = ['GT' => 'GTResult', 'IR' => 'IRResult', 'HV' => 'HVResult', 'RT' => 'RTResult', 'LC' => 'LCResult'];
$fail = (string)($_GET['fail'] ?? '');
if (isset($tests[$fail])) $where[] = "LTRIM(RTRIM({$tests[$fail]})) = 'Fail'";
if (isset($_GET['q']) && trim((string)$_GET['q']) !== '') { $where[] = 'PanelCode LIKE :q'; $P[':q'] = '%' . str_replace(['%', '_', '['], ['[%]', '[_]', '[[]'], mb_substr(trim((string)$_GET['q']), 0, 40)) . '%'; }
$W = implode(' AND ', $where);

// 12-12-2026 (plant: "HVIR ka data nahi aa raha" — the tester's table has 1.8 million tests): $split = ['<' | '>=', boundary] reads only
// the tests before / from the boundary, so the tester's history and our copy are read together without counting a test twice
$runQ = function (PDO $pdo, string $tq, ?array $split = null, string $xw = '', string $msql = '') use ($limit, $W, $P, $from, $to, $modelSql, $today, $codeFmt): array {
    // 12-12-2026: our copy knows each test's model (ModelName — the model of a barcode too); the tester's table: the code's first part
    if ($msql !== '') $modelSql = $msql;
    $W = str_replace('{MODEL}', $modelSql, $W);
    $sw = $split ? " AND TestDateTime {$split[0]} CAST(:b AS datetime2(3))" : '';
    if ($split) { $W .= $sw; $P[':b'] = $split[1]; }
    if ($xw !== '') { $W .= " AND $xw"; $sw .= " AND $xw"; }   // 12-12-2026: tests shown from our copy at their real time
    // the last test of every assy line, whatever the date filter — shows a tester whose PC clock is wrong (old year).
    // Read FIRST (10-12-2026): a test saved while this request runs then shows in the list too, never only here
    $last = $pdo->query("SELECT CAST(AssyLine AS varchar(20)) AS k, CONVERT(char(19), MAX(TestDateTime), 120) AS last, CONVERT(char(19), MIN(TestDateTime), 120) AS first, COUNT(*) AS n FROM $tq" . ($split ? ' WHERE 1 = 1' . str_replace(':b', $pdo->quote($split[1]), $sw) : '') . " GROUP BY CAST(AssyLine AS varchar(20)) ORDER BY 1")->fetchAll(PDO::FETCH_ASSOC);
    // 11-12-2026 (plant: "serial nhi aaya, kuch gadbad bhi na ho"): the tester still writes the model only, so the page numbers the tests
    // itself — AutoSerialNo = 1, 2, 3 … per model, assy line and day in test-time order (11-12-2026: "us model ka counter") (the serial of Model-Line-Date-Serial). Worked out in this
    // SELECT only: the HVIR database is never written. Numbered over the whole day before the other filters, so a filter never renumbers.
    try { $st = $pdo->prepare("SELECT TOP $limit * FROM (SELECT t.*, ROW_NUMBER() OVER (PARTITION BY $modelSql, CAST(t.AssyLine AS varchar(20)), CAST(t.TestDateTime AS DATE) ORDER BY t.TestDateTime, t.PanelCode) AS AutoSerialNo
        FROM $tq t WHERE t.TestDateTime >= CAST(:f2 AS DATE) AND t.TestDateTime < DATEADD(DAY, 1, CAST(:t2 AS DATE))) x WHERE $W ORDER BY TestDateTime DESC");
        $st->execute($P + [':f2' => $from, ':t2' => $to]); }
    catch (Throwable $e) { $st = $pdo->prepare("SELECT TOP $limit * FROM $tq WHERE $W ORDER BY TestDateTime DESC"); $st->execute($P); }   // as before, without the number
    $cols = []; for ($i = 0, $n = $st->columnCount(); $i < $n; $i++) $cols[] = (string)($st->getColumnMeta($i)['name'] ?? "c$i");
    $rows = [];
    while ($r = $st->fetch(PDO::FETCH_NUM)) $rows[] = array_map(fn($v) => is_string($v) ? trim($v) : $v, $r);

    // the summary over ALL matching tests (not only the rows sent)
    $one = function (string $sql) use ($pdo, $P) { $s = $pdo->prepare($sql); $s->execute($P); return $s->fetchAll(PDO::FETCH_ASSOC); };
    $sum = $one("SELECT COUNT(*) AS n, SUM(CASE WHEN LTRIM(RTRIM(FinalResult)) = 'Pass' THEN 1 ELSE 0 END) AS pass, SUM(CASE WHEN LTRIM(RTRIM(FinalResult)) = 'Fail' THEN 1 ELSE 0 END) AS fail,
        COUNT(DISTINCT PanelCode) AS panels,
        SUM(CASE WHEN LTRIM(RTRIM(GTResult)) = 'Fail' THEN 1 ELSE 0 END) AS GT, SUM(CASE WHEN LTRIM(RTRIM(IRResult)) = 'Fail' THEN 1 ELSE 0 END) AS IR,
        SUM(CASE WHEN LTRIM(RTRIM(HVResult)) = 'Fail' THEN 1 ELSE 0 END) AS HV, SUM(CASE WHEN LTRIM(RTRIM(RTResult)) = 'Fail' THEN 1 ELSE 0 END) AS RT,
        SUM(CASE WHEN LTRIM(RTRIM(LCResult)) = 'Fail' THEN 1 ELSE 0 END) AS LC FROM $tq WHERE $W")[0] ?? [];
    $grp = fn(string $k) => $one("SELECT $k AS k, COUNT(*) AS n, SUM(CASE WHEN LTRIM(RTRIM(FinalResult)) = 'Fail' THEN 1 ELSE 0 END) AS fail FROM $tq WHERE $W GROUP BY $k ORDER BY $k");
    // 12-12-2026: the models — the 300 with most tests (old serial codes without '-' are each their own "model": 1.8 million groups ran the page out of memory)
    $grpTop = fn(string $k) => $one("SELECT TOP 300 $k AS k, COUNT(*) AS n, SUM(CASE WHEN LTRIM(RTRIM(FinalResult)) = 'Fail' THEN 1 ELSE 0 END) AS fail FROM $tq WHERE $W GROUP BY $k ORDER BY COUNT(*) DESC");
    $out = [
        'ok' => true, 'from' => $from, 'to' => $to, 'cols' => $cols, 'rows' => $rows, 'limit' => $limit,
        'summary' => [
            'total' => (int)($sum['n'] ?? 0), 'pass' => (int)($sum['pass'] ?? 0), 'fail' => (int)($sum['fail'] ?? 0), 'panels' => (int)($sum['panels'] ?? 0),
            'byTest' => ['GT' => (int)($sum['GT'] ?? 0), 'IR' => (int)($sum['IR'] ?? 0), 'HV' => (int)($sum['HV'] ?? 0), 'RT' => (int)($sum['RT'] ?? 0), 'LC' => (int)($sum['LC'] ?? 0)],
            'byLine' => $grp('CAST(AssyLine AS varchar(20))'),
            'byCustomer' => $grp('LTRIM(RTRIM(CustomerCode))'),
            'byModel' => $grpTop($modelSql),
            'byDay' => $grp('CONVERT(char(10), TestDateTime, 23)'),
            'byHour' => $grp('DATEPART(hour, TestDateTime)'),
        ],
        'lastByLine' => $last, 'today' => $today, 'codeFmt' => $codeFmt,
        'at' => date('Y-m-d H:i:s'),
    ];
    return $out;
};
/** 12-12-2026: the tester's history (before our copy's first test) + our copy, as one answer */
function hvir_merge(array $h, array $c, int $limit): array
{
    $cols = $h['cols']; foreach ($c['cols'] as $x) if (!in_array($x, $cols, true)) $cols[] = $x;
    $remap = function (array $o) use ($cols): array {
        $ix = array_flip($o['cols']);
        return array_map(fn($r) => array_map(fn($n) => isset($ix[$n]) ? ($r[$ix[$n]] ?? null) : null, $cols), $o['rows']);
    };
    $rows = array_merge($remap($c), $remap($h));
    $ti = array_search('TestDateTime', $cols, true);
    if ($ti !== false) usort($rows, fn($a, $b) => strcmp((string)$b[$ti], (string)$a[$ti]));
    $grp = function (array $a, array $b): array {
        $m = [];
        foreach ([$a, $b] as $l) foreach ($l as $g) { $k = (string)$g['k']; $m[$k] ??= ['k' => $g['k'], 'n' => 0, 'fail' => 0]; $m[$k]['n'] += (int)$g['n']; $m[$k]['fail'] += (int)$g['fail']; }
        ksort($m); return array_values($m);
    };
    $S = $c['summary']; $T = $h['summary'];
    foreach (['total', 'pass', 'fail', 'panels'] as $k) $S[$k] = (int)($S[$k] ?? 0) + (int)($T[$k] ?? 0);
    foreach ($S['byTest'] as $k => $v) $S['byTest'][$k] = (int)$v + (int)($T['byTest'][$k] ?? 0);
    foreach (['byLine', 'byCustomer', 'byModel', 'byDay', 'byHour'] as $k) $S[$k] = $grp($T[$k] ?? [], $S[$k] ?? []);
    usort($S['byModel'], fn($a, $b) => $b['n'] <=> $a['n']); $S['byModel'] = array_slice($S['byModel'], 0, 300);
    $L = [];
    foreach ([$h['lastByLine'] ?? [], $c['lastByLine'] ?? []] as $l) foreach ($l as $x) {
        $k = (string)$x['k'];
        if (!isset($L[$k])) { $L[$k] = $x; $L[$k]['n'] = (int)$x['n']; continue; }
        $L[$k]['last'] = max((string)$L[$k]['last'], (string)$x['last']); $L[$k]['first'] = min((string)$L[$k]['first'], (string)$x['first']); $L[$k]['n'] += (int)$x['n'];
    }
    ksort($L);
    return array_merge($c, ['cols' => $cols, 'rows' => array_slice($rows, 0, $limit), 'summary' => $S, 'lastByLine' => array_values($L)]);
}

try {
    $out = null;
    if ($cap) {
        try {
            try { $cap[0]->exec('SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED'); } catch (Throwable $e) {}   // 12-12-2026: a copy being written never blocks the page
            // 12-12-2026: our copy has every test from its first one on; the tester's own table has the history before it
            // the boundary is FIXED: the first test of our copy (10-12-2026 14:21:06). Our copy also keeps old-dated rows (a tester PC
            // with a wrong clock, the model-only rows) — those stay on the tester's side, so the boundary never moves back
            $bnd = HVCAP_START;
            $capCols = []; try { $capCols = hvcap_cols($cap[0]); } catch (Throwable $e) {}
            $capM = in_array('ModelName', $capCols, true) ? "COALESCE(NULLIF(LTRIM(RTRIM(ModelName)), ''), $modelSql)" : '';
            $out = $runQ($cap[0], $cap[1], $bnd !== '' ? ['>=', $bnd] : null, '', $capM);
            if ($bnd !== '') {
                // a test whose tester clock was wrong is in our copy at its real time: not counted again from the tester
                $fixed = [];
                try { $fixed = array_values(array_filter(array_map('intval', $cap[0]->query('SELECT TOP 20000 TRId FROM dbo.' . HVCAP_TABLE . ' WHERE RealTime IS NOT NULL')->fetchAll(PDO::FETCH_COLUMN)))); } catch (Throwable $e) {}
                $xw = $fixed ? 'TRId NOT IN (' . implode(',', $fixed) . ')' : '';
                try { $testerPdo = $testerPdo ?: $connectTester(); $out = hvir_merge($runQ($testerPdo, $tq, ['<', $bnd], $xw), $out, $limit); $out['history'] = ['from' => 'tester', 'before' => $bnd]; }
                catch (Throwable $e) { $out['history'] = ['error' => 'tester not reachable: only our copy shown']; }
            }
            $ci = $cap[0]->query("SELECT CONVERT(char(19), MAX(CapAt), 120) AS last, SUM(CASE WHEN CapAt >= CAST(GETDATE() AS DATE) THEN 1 ELSE 0 END) AS today, COUNT(*) AS n FROM $cap[1]")->fetch(PDO::FETCH_ASSOC) ?: [];
            $out['source'] = 'capture'; $out['capture'] = ['last' => $ci['last'] ?? '', 'today' => (int)($ci['today'] ?? 0), 'n' => (int)($ci['n'] ?? 0)];
            $out['capture']['task'] = is_array($capSt ?? null) ? array_intersect_key($capSt, array_flip(['ok', 'at', 'host', 'by', 'error'])) : null;   // the capture task's last look (before this page's own look)
        } catch (Throwable $e) { $out = null; }   // our copy not readable: the tester's table, as before
    }
    if ($out === null) { $testerPdo = $testerPdo ?: $connectTester(); $out = $runQ($testerPdo, $tq); $out['source'] = 'tester'; }
    if (!$hvAdmin) $out = ['ok' => $out['ok'] ?? true, 'summary' => $out['summary'] ?? null, 'total' => $out['total'] ?? null, 'source' => $out['source'] ?? '', 'at' => $out['at'] ?? null];
    echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
} catch (Throwable $e) {
    echo json_encode(['ok' => false, 'error' => 'HVIR query failed: ' . preg_replace('/(PWD|Password)=[^;]*/i', '$1=***', $e->getMessage())], JSON_UNESCAPED_UNICODE);
}
