<?php
/**
 * scantest.php (10-12-2026, plant: "scanning wala software … tum test mode me bna do, abhi live me mt change krna") —
 * the TEST database of the web Scan Station: packed pieces, rejected scans and the models / companies added or changed in
 * TEST. Kept in the software's own settings database (EMS_LinePulse_App — shared by both web servers), else a SQLite
 * file of this PC (data/scantest/scantest.sqlite). The line databases are only READ (models, duplicate check, reports):
 * nothing is ever written to them from here.
 */
declare(strict_types=1);
require_once __DIR__ . '/store.php';
require_once __DIR__ . '/scanrules.php';

function st_file(): string { return $GLOBALS['EMS_SCANTEST_DB'] ?? (store_dir() . '/scantest/scantest.sqlite'); }

/** the TEST database: the settings database when it answers, else this PC's SQLite file */
function st_db(): PDO
{
    static $c = null;
    if ($c) return $c;
    $a = empty($GLOBALS['EMS_SCANTEST_DB']) ? appdb() : null;
    if (!$a) {
        $f = st_file();
        if (!is_dir(dirname($f))) @mkdir(dirname($f), 0775, true);
        $a = new PDO('sqlite:' . $f, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $a->exec('PRAGMA busy_timeout = 5000');
    }
    st_tables($a);
    return $c = $a;
}
function st_sqlite(PDO $a): bool { return $a->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite'; }
function st_t(PDO $a, string $t): string { return (st_sqlite($a) ? '' : 'dbo.') . $t; }

function st_tables(PDO $a): void
{
    if (st_sqlite($a)) {
        $a->exec('CREATE TABLE IF NOT EXISTS ScanTest_Status (ScanId INTEGER PRIMARY KEY AUTOINCREMENT, Line INTEGER NOT NULL, MMId INTEGER NOT NULL, Model TEXT, ComponentBarcode TEXT, ProductBarcode TEXT NOT NULL, CartonBarcode TEXT, ScanDate TEXT NOT NULL, Station TEXT, ByUser TEXT)');
        $a->exec('CREATE INDEX IF NOT EXISTS IX_ScanTest_Status_P ON ScanTest_Status (Line, ProductBarcode)');
        $a->exec('CREATE INDEX IF NOT EXISTS IX_ScanTest_Status_D ON ScanTest_Status (Line, ScanDate)');
        $a->exec('CREATE TABLE IF NOT EXISTS ScanTest_False (FSId INTEGER PRIMARY KEY AUTOINCREMENT, Line INTEGER NOT NULL, MMId INTEGER, Model TEXT, FalseBarcode TEXT, ErrorMessage TEXT, ErrorDateTime TEXT NOT NULL, Station TEXT, ByUser TEXT)');
        $a->exec('CREATE INDEX IF NOT EXISTS IX_ScanTest_False_D ON ScanTest_False (Line, ErrorDateTime)');
        $a->exec('CREATE TABLE IF NOT EXISTS ScanTest_Master (Line INTEGER NOT NULL, Kind TEXT NOT NULL, Id INTEGER NOT NULL, Doc TEXT NOT NULL, UpdatedAt TEXT NOT NULL, ByUser TEXT, PRIMARY KEY (Line, Kind, Id))');
        return;
    }
    $a->exec("IF OBJECT_ID(N'dbo.ScanTest_Status') IS NULL BEGIN
        CREATE TABLE dbo.ScanTest_Status (ScanId bigint IDENTITY(1,1) NOT NULL PRIMARY KEY, Line int NOT NULL, MMId int NOT NULL, Model nvarchar(200) NULL,
          ComponentBarcode nvarchar(200) NULL, ProductBarcode nvarchar(200) NOT NULL, CartonBarcode nvarchar(2000) NULL, ScanDate datetime2(0) NOT NULL,
          Station nvarchar(40) NULL, ByUser nvarchar(60) NULL);
        CREATE INDEX IX_ScanTest_Status_P ON dbo.ScanTest_Status (Line, ProductBarcode);
        CREATE INDEX IX_ScanTest_Status_D ON dbo.ScanTest_Status (Line, ScanDate); END");
    $a->exec("IF OBJECT_ID(N'dbo.ScanTest_False') IS NULL BEGIN
        CREATE TABLE dbo.ScanTest_False (FSId bigint IDENTITY(1,1) NOT NULL PRIMARY KEY, Line int NOT NULL, MMId int NULL, Model nvarchar(200) NULL,
          FalseBarcode nvarchar(200) NULL, ErrorMessage nvarchar(200) NULL, ErrorDateTime datetime2(0) NOT NULL, Station nvarchar(40) NULL, ByUser nvarchar(60) NULL);
        CREATE INDEX IX_ScanTest_False_D ON dbo.ScanTest_False (Line, ErrorDateTime); END");
    $a->exec("IF OBJECT_ID(N'dbo.ScanTest_Master') IS NULL
        CREATE TABLE dbo.ScanTest_Master (Line int NOT NULL, Kind varchar(10) NOT NULL, Id int NOT NULL, Doc nvarchar(max) NOT NULL, UpdatedAt datetime2(0) NOT NULL,
          ByUser nvarchar(60) NULL, CONSTRAINT PK_ScanTest_Master PRIMARY KEY (Line, Kind, Id))");
}

function st_q(PDO $a, string $sql, array $p = []): array { $s = $a->prepare($sql); $s->execute($p); return $s->fetchAll(PDO::FETCH_ASSOC); }

function st_now(): string { return function_exists('ems_now') ? substr(str_replace('T', ' ', ems_now()), 0, 19) : date('Y-m-d H:i:s'); }

/** was this serial packed in TEST on the line */
function st_dup_test(PDO $a, int $line, string $p): bool
{
    return (bool)st_q($a, 'SELECT ' . (st_sqlite($a) ? '' : 'TOP 1 ') . 'ScanId FROM ' . st_t($a, 'ScanTest_Status') . ' WHERE Line = ? AND ProductBarcode = ?' . (st_sqlite($a) ? ' LIMIT 1' : ''), [$line, $p]);
}

function st_save_piece(PDO $a, int $line, array $m, string $comp, string $prod, array $cartons, string $station, string $who): int
{
    $a->prepare('INSERT INTO ' . st_t($a, 'ScanTest_Status') . ' (Line, MMId, Model, ComponentBarcode, ProductBarcode, CartonBarcode, ScanDate, Station, ByUser) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      ->execute([$line, $m['mmId'], mb_substr($m['model'], 0, 200), mb_substr($comp, 0, 200), mb_substr($prod, 0, 200), mb_substr(implode(',', $cartons), 0, 2000), st_now(), mb_substr($station, 0, 40), mb_substr($who, 0, 60)]);
    return (int)$a->lastInsertId();
}

function st_save_reject(PDO $a, int $line, array $m, string $code, string $err, string $station, string $who): void
{
    $a->prepare('INSERT INTO ' . st_t($a, 'ScanTest_False') . ' (Line, MMId, Model, FalseBarcode, ErrorMessage, ErrorDateTime, Station, ByUser) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      ->execute([$line, $m['mmId'] ?: null, mb_substr($m['model'], 0, 200), mb_substr($code, 0, 200), $err, st_now(), mb_substr($station, 0, 40), mb_substr($who, 0, 60)]);
}

/** the models / companies added or changed in TEST for a line: ['model' => [id => doc], 'company' => [id => doc]] */
function st_master(PDO $a, int $line): array
{
    $o = ['model' => [], 'company' => []];
    foreach (st_q($a, 'SELECT Kind, Id, Doc FROM ' . st_t($a, 'ScanTest_Master') . ' WHERE Line = ?', [$line]) as $r) {
        $d = json_decode((string)$r['Doc'], true);
        if (is_array($d) && isset($o[$r['Kind']])) $o[$r['Kind']][(int)$r['Id']] = $d;
    }
    return $o;
}

function st_master_put(PDO $a, int $line, string $kind, int $id, array $doc, string $who): void
{
    $t = st_t($a, 'ScanTest_Master');
    $p = [json_encode($doc, JSON_UNESCAPED_UNICODE), st_now(), mb_substr($who, 0, 60), $line, $kind, $id];
    $u = $a->prepare("UPDATE $t SET Doc = ?, UpdatedAt = ?, ByUser = ? WHERE Line = ? AND Kind = ? AND Id = ?");
    $u->execute($p);
    if ($u->rowCount() === 0) $a->prepare("INSERT INTO $t (Doc, UpdatedAt, ByUser, Line, Kind, Id) VALUES (?, ?, ?, ?, ?, ?)")->execute($p);
}

/** the line's models with the TEST changes on top; companies too → [models, companies] */
function st_merge(array $lineModels, array $lineCompanies, array $test): array
{
    $co = [];
    foreach ($lineCompanies as $c) $co[(int)$c['companyId']] = $c + ['test' => false];
    foreach ($test['company'] as $id => $c) $co[$id] = ['companyId' => $id, 'title' => (string)($c['title'] ?? ''), 'panel' => !empty($c['panel']), 'blocked' => !empty($c['blocked']), 'test' => true];
    $ms = [];
    foreach ($lineModels as $m) $ms[(int)$m['mmId']] = $m + ['test' => false];
    foreach ($test['model'] as $id => $m) $ms[$id] = sr_model($m + ['mmId' => $id]) + ['test' => true];
    foreach ($ms as $id => &$m) {   // the company's settings (panel scan, blocked, name) as they are now
        $c = $co[$m['companyId']] ?? null;
        if ($c) { $m['company'] = $c['title']; $m['panel'] = $c['panel']; $m['cBlocked'] = $c['blocked']; }
    }
    unset($m);
    $ms = array_values($ms);
    usort($ms, fn($x, $y) => [$x['company'], $x['model']] <=> [$y['company'], $y['model']]);
    $co = array_values($co);
    usort($co, fn($x, $y) => strcasecmp($x['title'], $y['title']));
    return [$ms, $co];
}

/** a new id in TEST: from 900001 up, above every id of the line and of TEST */
function st_next_id(array $ids): int { return max(SR_TEST_ID_START, ($ids ? max($ids) : 0) + 1); }

/** today in TEST on a line: counts, by model, the last scans (good and rejected) */
function st_today(PDO $a, int $line, string $day, int $recent = 30): array
{
    $from = "$day 00:00:00"; $to = "$day 23:59:59";
    $S = st_t($a, 'ScanTest_Status'); $F = st_t($a, 'ScanTest_False');
    $n = (int)(st_q($a, "SELECT COUNT(*) AS n FROM $S WHERE Line = ? AND ScanDate BETWEEN ? AND ?", [$line, $from, $to])[0]['n'] ?? 0);
    $r = (int)(st_q($a, "SELECT COUNT(*) AS n FROM $F WHERE Line = ? AND ErrorDateTime BETWEEN ? AND ?", [$line, $from, $to])[0]['n'] ?? 0);
    $by = st_q($a, "SELECT MMId AS mmId, MAX(Model) AS model, COUNT(*) AS n FROM $S WHERE Line = ? AND ScanDate BETWEEN ? AND ? GROUP BY MMId", [$line, $from, $to]);
    usort($by, fn($x, $y) => (int)$y['n'] <=> (int)$x['n']);
    $top = st_sqlite($a) ? '' : "TOP $recent ";
    $lim = st_sqlite($a) ? " LIMIT $recent" : '';
    $ok = st_q($a, "SELECT {$top}ScanDate AS t, 'OK' AS result, Model AS model, ProductBarcode AS serial, CartonBarcode AS carton, '' AS msg FROM $S WHERE Line = ? AND ScanDate BETWEEN ? AND ? ORDER BY ScanId DESC$lim", [$line, $from, $to]);
    $ng = st_q($a, "SELECT {$top}ErrorDateTime AS t, 'REJECTED' AS result, Model AS model, FalseBarcode AS serial, '' AS carton, ErrorMessage AS msg FROM $F WHERE Line = ? AND ErrorDateTime BETWEEN ? AND ? ORDER BY FSId DESC$lim", [$line, $from, $to]);
    $all = array_merge($ok, $ng);
    usort($all, fn($x, $y) => strcmp((string)$y['t'], (string)$x['t']));
    $last = $ok[0] ?? null;
    return ['packed' => $n, 'rejected' => $r, 'byModel' => array_map(fn($x) => ['mmId' => (int)$x['mmId'], 'model' => (string)$x['model'], 'n' => (int)$x['n']], $by),
        'recent' => array_slice($all, 0, $recent), 'last' => $last];
}

/**
 * Report of a period from the TEST database (the line database is read in api/scanstation.php with the same shape).
 * → ['pieces' => [[d, h, mmId, model, n, first, last]], 'rejects' => [[d, mmId, msg, n]]]
 */
function st_report_rows(PDO $a, int $line, string $from, string $to): array
{
    $S = st_t($a, 'ScanTest_Status'); $F = st_t($a, 'ScanTest_False');
    $lo = "$from 00:00:00"; $hi = "$to 23:59:59";
    if (st_sqlite($a)) {
        $p = st_q($a, "SELECT substr(ScanDate,1,10) AS d, CAST(substr(ScanDate,12,2) AS INTEGER) AS h, MMId AS mmId, MAX(Model) AS model, COUNT(*) AS n, MIN(ScanDate) AS first, MAX(ScanDate) AS last FROM $S WHERE Line = ? AND ScanDate BETWEEN ? AND ? GROUP BY substr(ScanDate,1,10), substr(ScanDate,12,2), MMId", [$line, $lo, $hi]);
        $r = st_q($a, "SELECT substr(ErrorDateTime,1,10) AS d, MMId AS mmId, ErrorMessage AS msg, COUNT(*) AS n FROM $F WHERE Line = ? AND ErrorDateTime BETWEEN ? AND ? GROUP BY substr(ErrorDateTime,1,10), MMId, ErrorMessage", [$line, $lo, $hi]);
    } else {
        $p = st_q($a, "SELECT CONVERT(char(10), ScanDate, 23) AS d, DATEPART(hour, ScanDate) AS h, MMId AS mmId, MAX(Model) AS model, COUNT(*) AS n, CONVERT(char(19), MIN(ScanDate), 120) AS first, CONVERT(char(19), MAX(ScanDate), 120) AS last FROM $S WHERE Line = ? AND ScanDate BETWEEN ? AND ? GROUP BY CONVERT(char(10), ScanDate, 23), DATEPART(hour, ScanDate), MMId", [$line, $lo, $hi]);
        $r = st_q($a, "SELECT CONVERT(char(10), ErrorDateTime, 23) AS d, MMId AS mmId, ErrorMessage AS msg, COUNT(*) AS n FROM $F WHERE Line = ? AND ErrorDateTime BETWEEN ? AND ? GROUP BY CONVERT(char(10), ErrorDateTime, 23), MMId, ErrorMessage", [$line, $lo, $hi]);
    }
    return ['pieces' => array_map(fn($x) => [(string)$x['d'], (int)$x['h'], (int)$x['mmId'], (string)$x['model'], (int)$x['n'], (string)$x['first'], (string)$x['last']], $p),
        'rejects' => array_map(fn($x) => [(string)$x['d'], (int)$x['mmId'], (string)$x['msg'], (int)$x['n']], $r)];
}
