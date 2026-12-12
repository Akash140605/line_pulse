<?php
/**
 * hvircap.php (11-12-2026, plant: "tester same code pe rewrite karta hai — time badle ya value badle tab entry create honi
 * chahiye hmare system pr"). The HVIR tester keeps ONE row per panel code and writes each new test over it, so its
 * database only has the last test of a model. This copies every test into OUR settings database before it is overwritten:
 *   - the tester's table is only READ (SELECT): never written, never locked;
 *   - every row whose time or values changed since the last look becomes a new row of dbo.HvirCapture — the same
 *     columns as the tester's table (plus CapId, CapAt), so the HVIR page reads it with the same queries;
 *   - the same test seen again (same panel code, line and test time) only updates its row (values completed later);
 *   - run every 10 s by admin/hvir_capture_run.php (scheduled task on ONE server); two runs never make a double row.
 */
declare(strict_types=1);
require_once __DIR__ . '/store.php';
require_once __DIR__ . '/clock.php';   // 11-12-2026: plant time (Asia/Kolkata) for CapAt and the status, also in the CLI task

const HVCAP_TABLE = 'HvirCapture';
const HVCAP_KEYS = ['PanelCode', 'AssyLine', 'TestDateTime'];
// 12-12-2026: the time of the first test in our copy — from here on our copy has every test; before it the tester's own table
const HVCAP_START = '2026-12-10 14:21:06.000';

/** the tester's database (config/hvir.php, never in git) and its table [pdo, '[dbo].[tbl]'] — null when not set up */
function hvcap_source(): ?array
{
    if (isset($GLOBALS['EMS_HVIR_SRC'])) return $GLOBALS['EMS_HVIR_SRC'];   // tests: [PDO, table]
    $f = __DIR__ . '/../config/hvir.php';
    if (!is_file($f)) return null;
    $C = require $f;
    $server = (string)($C['server'] ?? ''); $db = (string)($C['database'] ?? ''); $table = (string)($C['table'] ?? 'dbo.tbl_TestResult');
    if (!preg_match('/^[A-Za-z0-9_.\\\\-]+(,\d+)?$/', $server) || !preg_match('/^[A-Za-z0-9_]+$/', $db) || !preg_match('/^[A-Za-z0-9_]+\.[A-Za-z0-9_]+$/', $table)) return null;
    $u = (string)($C['user'] ?? ''); $p = (string)($C['password'] ?? '');
    $pdo = new PDO("sqlsrv:Server=$server;Database=$db;TrustServerCertificate=true;LoginTimeout=8", $u !== '' ? $u : null, $u !== '' ? $p : null,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::SQLSRV_ATTR_QUERY_TIMEOUT => 30]);
    [$s, $t] = explode('.', $table);
    return [$pdo, "[$s].[$t]"];
}

function hvcap_sqlite(PDO $a): bool { return $a->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite'; }
function hvcap_t(PDO $a): string { return hvcap_sqlite($a) ? HVCAP_TABLE : 'dbo.' . HVCAP_TABLE; }
function hvcap_col_ok(string $c): bool { return (bool)preg_match('/^[A-Za-z_][A-Za-z0-9_]{0,99}$/', $c) && !in_array(strtolower($c), ['capid', 'capat'], true); }

/** the columns our table has */
function hvcap_cols(PDO $a): array
{
    if (hvcap_sqlite($a)) return array_column($a->query('PRAGMA table_info(' . HVCAP_TABLE . ')')->fetchAll(PDO::FETCH_ASSOC), 'name');
    return $a->query("SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo." . HVCAP_TABLE . "') ORDER BY column_id")->fetchAll(PDO::FETCH_COLUMN);
}

/** our table with the tester's columns (made once; a column the tester adds later is added here too) */
function hvcap_table(PDO $a, array $srcCols): array
{
    $have = hvcap_cols($a);
    $lite = hvcap_sqlite($a);
    $type = function (string $c) use ($lite) {
        if ($c === 'TestDateTime') return $lite ? 'TEXT' : 'datetime2(3) NULL';
        if ($c === 'PanelCode') return $lite ? 'TEXT' : 'nvarchar(200) NULL';
        if ($c === 'AssyLine') return $lite ? 'TEXT' : 'nvarchar(50) NULL';
        return $lite ? 'TEXT' : 'nvarchar(1000) NULL';
    };
    if (!$have) {
        $defs = [];
        foreach (array_unique(array_merge(HVCAP_KEYS, $srcCols)) as $c) if (hvcap_col_ok($c)) $defs[] = "[$c] " . $type($c);
        if ($lite) {
            $a->exec('CREATE TABLE IF NOT EXISTS ' . HVCAP_TABLE . ' (CapId INTEGER PRIMARY KEY AUTOINCREMENT, CapAt TEXT NOT NULL, ' . implode(', ', $defs) . ')');
            $a->exec('CREATE UNIQUE INDEX IF NOT EXISTS UX_HvirCapture_Test ON ' . HVCAP_TABLE . ' (PanelCode, AssyLine, TestDateTime)');
        } else {
            $a->exec("IF OBJECT_ID(N'dbo." . HVCAP_TABLE . "') IS NULL CREATE TABLE dbo." . HVCAP_TABLE . ' (CapId bigint IDENTITY(1,1) NOT NULL PRIMARY KEY, CapAt datetime2(0) NOT NULL CONSTRAINT DF_HvirCapture_CapAt DEFAULT SYSDATETIME(), ' . implode(', ', $defs) . ')');
            $a->exec("IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_HvirCapture_Test') CREATE INDEX IX_HvirCapture_Test ON dbo." . HVCAP_TABLE . ' (PanelCode, AssyLine, TestDateTime)');
            $a->exec("IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_HvirCapture_Time') CREATE INDEX IX_HvirCapture_Time ON dbo." . HVCAP_TABLE . ' (TestDateTime)');
        }
        $have = hvcap_cols($a);
    }
    // 12-12-2026 (plant: "entry hamare database me serial number ke saath"): our own columns — the test's serial of its model,
    // assy line and day (1, 2, 3 … in test-time order) and its full code Model-Line-DDMMYY-0001
    foreach (['SerialNo' => $lite ? 'INTEGER' : 'int NULL', 'FullCode' => $lite ? 'TEXT' : 'nvarchar(250) NULL', 'SavedAt' => $lite ? 'TEXT' : 'datetime2(3) NULL', 'RealTime' => $lite ? 'TEXT' : 'datetime2(3) NULL', 'ModelName' => $lite ? 'TEXT' : 'nvarchar(200) NULL'] as $c => $ty) {
        if (in_array($c, $have, true)) continue;
        $a->exec('ALTER TABLE ' . hvcap_t($a) . " ADD [$c] $ty");
        $have[] = $c;
    }
    foreach ($srcCols as $c) {
        if (!hvcap_col_ok($c) || in_array($c, $have, true) || in_array($c, ['SerialNo', 'FullCode', 'SavedAt', 'RealTime', 'ModelName'], true)) continue;
        $a->exec('ALTER TABLE ' . hvcap_t($a) . " ADD [$c] " . $type($c));
        $have[] = $c;
    }
    return $have;
}

/** one value as text: a SQL Server datetime may come as an object */
function hvcap_val($v): ?string
{
    if ($v === null) return null;
    if ($v instanceof DateTimeInterface) return $v->format('Y-m-d H:i:s.v');
    if (is_array($v) && isset($v['date'])) return substr((string)$v['date'], 0, 23);
    $s = trim((string)$v);
    return $s;
}

/** a test time as 'YYYY-MM-DD HH:MM:SS.mmm' (null when it is not a time) */
function hvcap_time(?string $v): ?string
{
    if ($v === null || !preg_match('/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,7}))?/', $v, $m)) return null;
    return $m[1] . ' ' . $m[2] . '.' . str_pad(substr($m[3] ?? '0', 0, 3), 3, '0');
}

/**
 * 12-12-2026 (plant: HVIR page showed 9 tests, the tester has years of tests): the one-time FULL copy of the tester's table,
 * claimed in the shared settings store so only ONE server (or page load) does it; done → never again (until reset).
 */
// 12-12-2026: OFF — the tester's table has 1.8 million tests; the page reads that history from the tester itself (api/hvir.php hvir_merge)
function hvcap_full_pending(): bool { return false; }
function hvcap_full_claim(): bool
{
    $me = gethostname() . '#' . getmypid(); $got = false;
    store_update('hvir_capture_full', function (array $d) use (&$got, $me) {
        if (!empty($d['done'])) return $d;
        if (!empty($d['run']) && time() - (int)strtotime((string)($d['runAt'] ?? '')) < 900) return $d;   // another one is copying
        $got = true;
        return ['run' => $me, 'runAt' => date('Y-m-d H:i:s')];
    });
    return $got;
}
function hvcap_full_mark(?array $r, string $err = ''): void
{
    store_update('hvir_capture_full', fn(array $d) => $r ? ['done' => date('Y-m-d H:i:s'), 'by' => gethostname(), 'seen' => $r['seen'], 'new' => $r['new'], 'ms' => $r['ms']]
        : ['error' => mb_substr($err, 0, 300), 'at' => date('Y-m-d H:i:s')]);
}

/**
 * 12-12-2026 (plant: "HVIR history nahi aa rahi"): the FULL copy of the tester's table, streamed — row by row, only the tests
 * we do not have yet, inserted many rows per statement, nothing held in memory (the tester's table has a very long history).
 * Keeps its claim alive while it runs (hvir_capture_full.runAt), so no other server starts a second copy.
 */
function hvcap_full_copy(PDO $app, array $src): array
{
    $t0 = microtime(true); $beat = time();
    [$s, $tq] = $src;
    $st = $s->query("SELECT * FROM $tq");
    $cols = []; for ($i = 0, $n = $st->columnCount(); $i < $n; $i++) $cols[] = (string)($st->getColumnMeta($i)['name'] ?? "c$i");
    $have = hvcap_table($app, $cols);
    $use = array_values(array_filter($cols, fn($c) => hvcap_col_ok($c) && in_array($c, $have, true)));
    $T = hvcap_t($app); $lite = hvcap_sqlite($app);
    $haveK = [];
    $q = $app->query($lite ? "SELECT PanelCode, AssyLine, TestDateTime FROM $T" : "SELECT PanelCode, CAST(AssyLine AS nvarchar(50)) AS AssyLine, CONVERT(varchar(23), TestDateTime, 121) AS TestDateTime FROM $T");
    while ($k = $q->fetch(PDO::FETCH_NUM)) $haveK[trim((string)$k[0]) . '|' . trim((string)$k[1]) . '|' . substr((string)$k[2], 0, 23)] = 1;
    $q->closeCursor();
    $at = date('Y-m-d H:i:s');
    $per = max(1, min(200, intdiv(2000, count($use) + 1)));
    $one = '(?, ' . implode(', ', array_fill(0, count($use), '?')) . ')';
    $cache = [];
    $flush = function (array $buf) use ($app, $T, $use, $one, $at, &$cache): void {
        if (!$buf) return;
        $k = count($buf);
        $cache[$k] ??= $app->prepare("INSERT INTO $T (CapAt, " . implode(', ', array_map(fn($c) => "[$c]", $use)) . ') VALUES ' . implode(', ', array_fill(0, $k, $one)));
        $p = [];
        foreach ($buf as $row) { $p[] = $at; foreach ($use as $c) $p[] = $row[$c] ?? null; }
        $cache[$k]->execute($p);
    };
    $seen = 0; $new = 0; $buf = [];
    while ($r = $st->fetch(PDO::FETCH_ASSOC)) {
        $seen++;
        $row = [];
        foreach ($use as $c) $row[$c] = hvcap_val($r[$c] ?? null);
        $row['TestDateTime'] = hvcap_time($row['TestDateTime'] ?? null);
        if ($row['TestDateTime'] === null) continue;
        $key = trim((string)($row['PanelCode'] ?? '')) . '|' . trim((string)($row['AssyLine'] ?? '')) . '|' . $row['TestDateTime'];
        if (isset($haveK[$key])) continue;
        $haveK[$key] = 1; $buf[] = $row;
        if (count($buf) >= $per) { $flush($buf); $new += count($buf); $buf = []; }
        if (time() - $beat >= 30) {   // still copying: keep the claim
            $beat = time();
            try { store_update('hvir_capture_full', fn(array $d) => empty($d['done']) ? ['run' => $d['run'] ?? gethostname(), 'runAt' => date('Y-m-d H:i:s'), 'seen' => $seen, 'new' => $new] : $d); } catch (Throwable $e) {}
        }
    }
    $flush($buf); $new += count($buf);
    return ['seen' => $seen, 'new' => $new, 'updated' => 0, 'ms' => (int)round((microtime(true) - $t0) * 1000)];
}

/**
 * 12-12-2026: stores tests in our copy — the ones we have (same code, line, test time) are updated, the others inserted many
 * per statement. Used by the 10-second look and by the tester's history table (every version the tester ever wrote).
 * Returns [new, updated].
 */
function hvcap_store(PDO $app, array $use, array $changed): array
{
    $new = 0; $upd = 0;
    if (!$changed) return [0, 0];
        // 12-12-2026: fast — the tests we have of these codes are read in a few queries (not one per row), the new ones
        // inserted many per statement; a test we have already is updated (a value the tester filled in later)
        $T = hvcap_t($app); $lite = hvcap_sqlite($app);
        $kOf = fn($code, $line, $tm) => trim((string)$code) . '|' . trim((string)$line) . '|' . substr((string)$tm, 0, 23);
        $have = [];
        $codes = array_values(array_unique(array_map(fn($r) => trim((string)($r['PanelCode'] ?? '')), $changed)));
        foreach (array_chunk($codes, 500) as $cc) {
            $q = $app->prepare(($lite ? "SELECT CapId, PanelCode, AssyLine, TestDateTime FROM $T" : "SELECT CapId, PanelCode, CAST(AssyLine AS nvarchar(50)), CONVERT(varchar(23), TestDateTime, 121) FROM $T")
                . ' WHERE PanelCode IN (' . implode(', ', array_fill(0, count($cc), '?')) . ')');
            $q->execute($cc);
            while ($k = $q->fetch(PDO::FETCH_NUM)) $have[$kOf($k[1], $k[2], $k[3])] = $k[0];
            $q->closeCursor();
        }
        $setCols = array_values(array_filter($use, fn($c) => !in_array($c, [...HVCAP_KEYS, 'RealTime'], true)));
        $up = $setCols ? $app->prepare("UPDATE $T SET " . implode(', ', array_map(fn($c) => "[$c] = ?", $setCols)) . ' WHERE CapId = ?') : null;
        $at = date('Y-m-d H:i:s');
        $per = max(1, min(200, intdiv(2000, count($use) + 1)));
        $one = '(?, ' . implode(', ', array_fill(0, count($use), '?')) . ')';
        $buf = []; $cache = [];
        $flush = function () use (&$buf, &$cache, &$new, $app, $T, $use, $one, $at): void {
            if (!$buf) return;
            $k = count($buf);
            $cache[$k] ??= $app->prepare("INSERT INTO $T (CapAt, " . implode(', ', array_map(fn($c) => "[$c]", $use)) . ') VALUES ' . implode(', ', array_fill(0, $k, $one)));
            $p = []; foreach ($buf as $row) { $p[] = $at; foreach ($use as $c) $p[] = $row[$c] ?? null; }
            $cache[$k]->execute($p);
            $new += $k; $buf = [];
        };
        foreach ($changed as $row) {
            $key = $kOf($row['PanelCode'] ?? '', $row['AssyLine'] ?? '', $row['TestDateTime']);
            if (isset($have[$key])) {
                if ($up && $have[$key] !== true) { $up->execute([...array_map(fn($c) => $row[$c] ?? null, $setCols), $have[$key]]); $upd++; }
                continue;
            }
            $have[$key] = true; $buf[] = $row;
            if (count($buf) >= $per) $flush();
        }
        $flush();
        return [$new, $upd];
}

/**
 * 12-12-2026: gives every test of our copy that has none its serial and full code. A code the tester already wrote as
 * Model-Line-DDMMYY-Serial keeps its own; a model-only code gets 1 + the tests of that model, assy line and day before it.
 */
function hvcap_serials(PDO $app): int
{
    $T = hvcap_t($app);
    // 12-12-2026: only the tests the page shows from our copy (from HVCAP_START on, at their real time) whose model is known
    // (hvcap_models); the serial counts the tests of that MODEL (not of the barcode), assy line and real day before it
    $lite = hvcap_sqlite($app);
    $rows = $app->query("SELECT " . ($lite ? '' : 'TOP 2000 ') . "CapId, PanelCode, AssyLine, COALESCE(RealTime, TestDateTime) AS T, ModelName FROM $T WHERE SerialNo IS NULL AND ModelName IS NOT NULL AND COALESCE(RealTime, TestDateTime) >= '" . HVCAP_START . "' ORDER BY COALESCE(RealTime, TestDateTime)" . ($lite ? ' LIMIT 2000' : ''))->fetchAll(PDO::FETCH_NUM);
    if (!$rows) return 0;
    $cnt = $app->prepare("SELECT COUNT(*) FROM $T WHERE ModelName = ? AND AssyLine = ? AND COALESCE(RealTime, TestDateTime) >= ? AND COALESCE(RealTime, TestDateTime) < ?");
    $up = $app->prepare("UPDATE $T SET SerialNo = ?, FullCode = ? WHERE CapId = ?");
    $n = 0;
    foreach ($rows as [$id, $code, $line, $tm, $model]) {
        $code = trim((string)$code); $line = trim((string)$line); $tm = substr((string)$tm, 0, 23); $model = trim((string)$model);
        if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $tm, $d)) continue;
        if (preg_match('/^(.+?)-([A-Za-z0-9]{1,3})-(\d{6})-(\d{1,6})$/', $code, $m)) { $up->execute([(int)$m[4], $code, $id]); $n++; continue; }
        $cnt->execute([$model, $line, "$d[1]-$d[2]-$d[3] 00:00:00.000", $tm]);
        $sn = (int)$cnt->fetchColumn() + 1; $cnt->closeCursor();
        $up->execute([$sn, sprintf('%s-%s-%s%s%s-%04d', preg_replace('/\s+/', '', $model), $line, $d[3], $d[2], substr($d[1], 2), $sn), $id]);
        $n++;
    }
    return $n;
}

/**
 * 12-12-2026 (plant: Line 1's tester writes the panel's whole barcode, not the model): the model of each test of our copy.
 * A code with '-' or a short one is the model itself (as before). A barcode: the model whose code sits in it (the line's
 * Tab_ModelMaster ModelCode at VStartIndex…VEndIndex or at the start — lib/barcodemodel.php, the line database is only read,
 * its list kept 10 minutes), else the piece among the line's recent scans. Not found: the barcode itself.
 */
function hvcap_models(PDO $app): int
{
    $T = hvcap_t($app); $lite = hvcap_sqlite($app);
    $rows = $app->query("SELECT " . ($lite ? '' : 'TOP 300 ') . "CapId, PanelCode, AssyLine FROM $T WHERE ModelName IS NULL AND COALESCE(RealTime, TestDateTime) >= '" . HVCAP_START . "' ORDER BY COALESCE(RealTime, TestDateTime)" . ($lite ? ' LIMIT 300' : ''))->fetchAll(PDO::FETCH_NUM);
    if (!$rows) return 0;
    require_once __DIR__ . '/barcodemodel.php';
    $up = $app->prepare("UPDATE $T SET ModelName = ?, SerialNo = NULL, FullCode = NULL WHERE CapId = ?");
    $n = 0;
    foreach ($rows as [$id, $code, $line]) {
        $code = trim((string)$code); $ln = (int)trim((string)$line);
        $model = explode('-', $code)[0];
        // a barcode (12+ characters with 6 digits in a row), or a bare model code of the line master (6–8 digits: 1200751 → 70DLIM 5)
        if (!str_contains($code, '-') && ((strlen($code) >= 12 && preg_match('/\d{6}/', $code)) || preg_match('/^\d{6,8}$/', $code)) && $ln >= 1 && $ln <= 4) {
            $hit = hvcap_barcode_model($ln, $code);
            if ($hit) $model = $hit;
        }
        $up->execute([mb_substr($model, 0, 200), $id]); $n++;
    }
    return $n;
}

/** the model of a barcode on line $ln (null = not found) */
function hvcap_barcode_model(int $ln, string $code): ?string
{
    require_once __DIR__ . '/barcodemodel.php';
    $models = $GLOBALS['EMS_HVIR_LINEMODELS'][$ln] ?? null;   // tests
    if ($models === null) {
        // the line's model list the Scan station keeps (data/scantest/master_lineN.json, made from the line database)
        $sf = store_dir() . "/scantest/master_line$ln.json";
        $sj = is_file($sf) ? json_decode((string)file_get_contents($sf), true) : null;
        if (is_array($sj['models'] ?? null) && $sj['models']) {
            $models = [];
            foreach ($sj['models'] as $r) if (empty($r['mBlocked'])) $models[] = ['mmId' => (int)($r['mmId'] ?? 0), 'model' => trim((string)($r['model'] ?? '')), 'code' => trim((string)($r['code'] ?? '')), 'vStart' => (int)($r['vs'] ?? 0), 'vEnd' => (int)($r['ve'] ?? 0), 'company' => trim((string)($r['company'] ?? ''))];
        }
    }
    if ($models === null) {
        $f = store_dir() . "/hvir_models_line$ln.json";
        $models = is_file($f) && time() - (int)@filemtime($f) < 600 ? json_decode((string)file_get_contents($f), true) : null;
        if (!is_array($models)) {
            try {
                require_once __DIR__ . '/../config/db.php';
                $_GET['line'] = (string)$ln;
                $pdo = get_db();
                $models = [];
                foreach ($pdo->query("SELECT m.MMId, m.Model, m.ModelCode, m.VStartIndex, m.VEndIndex, c.CompanyTitle FROM dbo.Tab_ModelMaster m LEFT JOIN dbo.Tab_CompanyMaster c ON c.CompanyId = m.CompanyId WHERE ISNULL(m.BlockStatus, 0) = 0") as $r)
                    $models[] = ['mmId' => (int)$r['MMId'], 'model' => trim((string)$r['Model']), 'code' => trim((string)$r['ModelCode']), 'vStart' => (int)$r['VStartIndex'], 'vEnd' => (int)$r['VEndIndex'], 'company' => trim((string)$r['CompanyTitle'])];
                @file_put_contents($f, json_encode($models));
            } catch (Throwable $e) { return null; }
        }
    }
    $m = bm_match($code, $models);
    if (!empty($m['best']['model'])) return $m['best']['model'];
    // 12-12-2026: several models share the code (1200973 = WTTUEA/BKSSDGTDA and WTT14UEA/BKSSDG5GTDA): the one whose name
    // has the longest piece (4+ letters / digits) in the barcode — "120097314UEA…" → WTT14UEA
    $best = null; $bl = 0; $tie = false; $u = strtoupper($code);
    foreach ($m['several'] ?? [] as $c) {
        $nm = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)$c['model'])); $l = 0;
        for ($i = 0, $n = strlen($nm); $i < $n; $i++) for ($k = $n - $i; $k > $l && $k >= 4; $k--) if (str_contains($u, substr($nm, $i, $k))) { $l = $k; break; }
        if ($l > $bl) { $best = $c['model']; $bl = $l; $tie = false; } elseif ($l === $bl && $l > 0) $tie = true;
    }
    return $best !== null && !$tie ? $best : null;
}

/**
 * 12-12-2026: the tester's history table <table>_Hist (made by deploy/lan2/hvir_history_install.sql: a trigger on the tester's
 * table writes every inserted / changed row as XML, HistAt = the SQL Server's own clock). Read only, from the last HistId we
 * took (store 'hvir_hist_pos'); each version is stored in our copy like a test seen by the 10-second look (SavedAt = HistAt).
 * No history table: nothing happens. Returns [new, updated].
 */
function hvcap_hist(PDO $app, array $src, array $use): array
{
    [$s, $tq] = $src;
    $hq = preg_match('/^\[(\w+)\]\.\[(\w+)\]$/', $tq, $m) ? "[$m[1]].[{$m[2]}_Hist]" : $tq . '_Hist';
    $lite = hvcap_sqlite($s);
    try { $s->query($lite ? "SELECT HistId FROM $hq LIMIT 0" : "SELECT TOP 0 HistId FROM $hq"); } catch (Throwable $e) { return [0, 0]; }
    $pos = (int)(store_read('hvir_hist_pos')['id'] ?? 0);
    $q = $s->prepare($lite ? "SELECT HistId, HistAt, RowXml FROM $hq WHERE HistId > ? ORDER BY HistId LIMIT 5000"
        : "SELECT TOP 5000 HistId, CONVERT(varchar(23), HistAt, 121) AS HistAt, CAST(RowXml AS nvarchar(max)) AS RowXml FROM $hq WHERE HistId > ? ORDER BY HistId");
    $q->execute([$pos]);
    $rows = []; $last = $pos;
    $useH = in_array('SavedAt', hvcap_cols($app), true) ? array_values(array_unique([...$use, 'SavedAt'])) : $use;
    while ($r = $q->fetch(PDO::FETCH_ASSOC)) {
        $last = max($last, (int)$r['HistId']);
        $x = @simplexml_load_string((string)$r['RowXml']);
        if (!$x) continue;
        $a = []; foreach ($x->attributes() as $k => $v) $a[(string)$k] = (string)$v;
        $row = [];
        foreach ($useH as $c) $row[$c] = $c === 'SavedAt' ? hvcap_time((string)$r['HistAt']) : hvcap_val($a[$c] ?? null);
        $row['TestDateTime'] = hvcap_time($row['TestDateTime'] ?? null);
        if ($row['TestDateTime'] === null) continue;
        $rows[] = $row;
    }
    $res = hvcap_store($app, $useH, $rows);
    if ($last > $pos) store_update('hvir_hist_pos', fn(array $d) => ['id' => max($last, (int)($d['id'] ?? 0)), 'at' => date('Y-m-d H:i:s')]);
    return $res;
}

/** 12-12-2026: dbo.HvirCaptureV — every column of our copy, TestDateTime = COALESCE(RealTime, TestDateTime), TesterTime = the
 * tester's own time. Made again when our copy has a new column. false when our copy has no RealTime column yet. */
function hvcap_view(PDO $a): bool
{
    $cols = hvcap_cols($a);
    if (!in_array('RealTime', $cols, true)) return false;
    $sel = [];
    foreach ($cols as $c) if ($c !== 'TestDateTime' && preg_match('/^[A-Za-z_][A-Za-z0-9_]{0,99}$/', $c)) $sel[] = "[$c]";
    $sel[] = 'COALESCE([RealTime], [TestDateTime]) AS [TestDateTime]'; $sel[] = '[TestDateTime] AS [TesterTime]';
    $V = HVCAP_TABLE . 'V';
    $n = (int)$a->query("SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.$V')")->fetchColumn();
    if ($n !== count($sel)) {
        $a->exec("IF OBJECT_ID(N'dbo.$V') IS NOT NULL DROP VIEW dbo.$V");
        $a->exec("CREATE VIEW dbo.$V AS SELECT " . implode(', ', $sel) . ' FROM dbo.' . HVCAP_TABLE);
    }
    return true;
}

function hvcap_hot_file(): string { return store_dir() . '/hvir_capture_hot.json'; }

function hvcap_state_file(): string { return store_dir() . '/hvir_capture_state.json'; }

/**
 * one look at the tester's table: the rows that are new or changed since the last look go into our table.
 * Returns ['seen' => rows read, 'new' => tests added, 'updated' => tests completed, 'ms' => time taken].
 */
function hvcap_run(PDO $app, array $src, bool $full = false, bool $fast = false): array
{
    if ($full) return hvcap_full_copy($app, $src);
    $t0 = microtime(true);
    [$s, $tq] = $src;
    // 12-12-2026 (plant: "10 second me miss ho sakta hai — sync karo"): the FAST look, every 2 s — only the rows the tester is
    // writing now: its newest 300 rows (new tests) and the rows it wrote in the last 3 days (the codes it writes each next test
    // over), found by TRId (the table's key: a quick look, no scan of its 1.8 million rows)
    if ($fast) {
        $hot = @json_decode((string)@file_get_contents(hvcap_hot_file()), true);
        $hot = is_array($hot) ? array_values(array_filter(array_map('intval', $hot), fn($v) => $v > 0)) : [];
        $mx = (int)$s->query("SELECT MAX(TRId) FROM $tq")->fetchColumn();
        $st = $s->query("SELECT * FROM $tq WHERE TRId > " . max(0, $mx - 300) . ($hot ? ' OR TRId IN (' . implode(',', array_slice($hot, 0, 2000)) . ')' : ''));
    }
    // a big table (the tester keeps history too): only the last 3 days are looked at, else every row
    // 11-12-2026: $full = every row once (the history the tester has, so the page keeps showing the old days)
    $big = !$fast && (int)$s->query("SELECT COUNT(*) FROM $tq")->fetchColumn() > 20000;
    // 12-12-2026 (plant: tests made, nothing came): a tester PC with a wrong clock writes old dates (Line 1 wrote 06-10-2026 on
    // 12-12-2026), so the look is not only "the last 3 days": also the newest rows by TRId (new tests, whatever their date) and
    // the model-only codes (short codes: the rows the tester writes each next test over)
    $lite = hvcap_sqlite($s);
    $w = $lite ? "TestDateTime >= datetime('now', '-3 days') OR TestDateTime > datetime('now', '+1 day')"
               : 'TestDateTime >= DATEADD(DAY, -3, GETDATE()) OR TestDateTime > DATEADD(DAY, 1, GETDATE())';
    if ($big) { try { $mx = (int)$s->query("SELECT MAX(TRId) FROM $tq")->fetchColumn(); if ($mx > 0) $w .= ' OR TRId > ' . ($mx - 5000); } catch (Throwable $e) {} }
    if (!$fast) $st = $s->query("SELECT * FROM $tq" . ($big ? " WHERE $w" : ''));
    $cols = []; for ($i = 0, $n = $st->columnCount(); $i < $n; $i++) $cols[] = (string)($st->getColumnMeta($i)['name'] ?? "c$i");
    $have = hvcap_table($app, $cols);
    $use = array_values(array_filter($cols, fn($c) => hvcap_col_ok($c) && in_array($c, $have, true)));
    $stateF = hvcap_state_file();
    $prev = @json_decode((string)@file_get_contents($stateF), true);
    $prev = is_array($prev) ? $prev : [];
    $now = []; $changed = []; $seen = 0; $hotNew = []; $since = date('Y-m-d', strtotime('-3 days'));
    // 12-12-2026 (plant: "date time tum manage kar lo"): a tester PC with a wrong clock — a NEW test (TRId above the highest we
    // had seen) whose time is more than 15 min away from now gets RealTime = the time we first saw it (a look every 2 s)
    $mxF = store_dir() . '/hvir_capture_maxtrid.json';
    $prevMax = (int)(@json_decode((string)@file_get_contents($mxF), true)['max'] ?? 0); $runMax = $prevMax;
    $nowTs = time(); $nowS = date('Y-m-d H:i:s') . '.000';
    $useRT = in_array('RealTime', hvcap_cols($app), true);
    while ($r = $st->fetch(PDO::FETCH_ASSOC)) {
        $seen++;
        if (isset($r['TRId']) && hvcap_time(hvcap_val($r['TestDateTime'] ?? null)) >= $since) $hotNew[] = (int)$r['TRId'];
        $row = [];
        foreach ($use as $c) $row[$c] = hvcap_val($r[$c] ?? null);
        $row['TestDateTime'] = hvcap_time($row['TestDateTime'] ?? null);
        if ($row['TestDateTime'] === null) continue;
        $sig = sha1(json_encode($row, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
        $now[$sig] = 1;
        $tr = (int)($r['TRId'] ?? 0); if ($tr > $runMax) $runMax = $tr;
        if (!isset($prev[$sig])) {
            if ($useRT && $prevMax > 0 && $tr > $prevMax && abs($nowTs - (int)strtotime(substr($row['TestDateTime'], 0, 19))) > 900) $row['RealTime'] = $nowS;
            $changed[] = $row;
        }
    }
    $new = 0; $upd = 0;
    $useS = $useRT && array_filter($changed, fn($x) => isset($x['RealTime'])) ? [...$use, 'RealTime'] : $use;
    [$new, $upd] = hvcap_store($app, $useS, $changed);
    if ($runMax > $prevMax) @file_put_contents($mxF, json_encode(['max' => $runMax]), LOCK_EX);
    // 12-12-2026 (plant: "10 second me miss bhi ho sakta hai"): every version the tester wrote, from its history table (when
    // the plant has added it, deploy/lan2/hvir_history_install.sql) — nothing is lost between two looks
    try { [$hn, $hu] = hvcap_hist($app, $src, $use); $new += $hn; $upd += $hu; } catch (Throwable $e) {}
    // the fast look sees a few rows only: it adds to what the full look saw (never replaces it)
    @file_put_contents($stateF, json_encode($fast ? $prev + $now : $now), LOCK_EX);
    if (!$fast) @file_put_contents(hvcap_hot_file(), json_encode(array_values(array_unique($hotNew))), LOCK_EX);
    try { hvcap_models($app); } catch (Throwable $e) {}   // 12-12-2026: the model of a barcode (before the serial)
    try { hvcap_serials($app); } catch (Throwable $e) {}   // 12-12-2026: the serial of every new test (and of the older ones once)
    return ['seen' => $seen, 'new' => $new, 'updated' => $upd, 'ms' => (int)round((microtime(true) - $t0) * 1000)];
}

/** our table, when it has tests: [pdo, table name] — else null (the page then reads the tester's table as before) */
function hvcap_target(): ?array
{
    if (!empty($GLOBALS['EMS_HVCAP_OFF'])) return null;
    require_once __DIR__ . '/appdb.php';
    $a = appdb();
    if (!$a || hvcap_sqlite($a)) return null;
    try {
        $n = $a->query("SELECT CASE WHEN OBJECT_ID(N'dbo." . HVCAP_TABLE . "') IS NULL THEN 0 ELSE 1 END")->fetchColumn();
        if (!(int)$n) return null;
        if (!$a->query('SELECT TOP 1 1 FROM dbo.' . HVCAP_TABLE)->fetchColumn()) return null;
        // 12-12-2026: the page reads the view — TestDateTime = the real time (a wrong tester clock corrected), TesterTime = as written
        try { if (hvcap_view($a)) return [$a, '[dbo].[' . HVCAP_TABLE . 'V]']; } catch (Throwable $e) {}
        return [$a, '[dbo].[' . HVCAP_TABLE . ']'];
    } catch (Throwable $e) { return null; }
}
