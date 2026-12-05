<?php
/**
 * Scan checks of a line (05-12-2026, plant: "linkage, scanning, traceability — all from the software"). The line database
 * (studied 05-12-2026, all 4 lines: DB_EMS_Dixon) keeps, besides the good scans (ScanStatus: serial = ProductBarcode,
 * CartonBarcode, ComponentBarcode, model, time), every scan its scanner REFUSED (Tab_FalseScan: barcode, message, model, time):
 *   "Component and Model do not match." / "Component Code not found in Product barcode."   → wrong part / component (poka-yoke)
 *   "Product and Carton Barcode does not matched."                                        → carton label of another piece
 *   "Product barcode is already scanned." / "This Panel Code is duplicate…"              → the same serial twice
 *   "Wrong Length Product / Carton Barcode Scanned."                                       → a wrong barcode
 *   "This Panel Code is not tested in HVIR system…"                                        → HVIR interlock: not tested, sent back
 * READ ONLY: SELECTs on the line database (tests: tests/scanchecks_test.php). No test machine, operator or station data is
 * in the line databases — those stay entries of the KPI pages.
 */
declare(strict_types=1);

const SC_CATS = [
    'part' => 'Wrong part / component',
    'carton' => 'Carton label mismatch',
    'dup' => 'Serial scanned twice',
    'length' => 'Wrong barcode (length)',
    'hvir' => 'HVIR not tested (blocked)',
    'other' => 'Other scan error',
];

/** the kind of a refused scan from its message */
function sc_cat(string $msg): string
{
    $m = strtolower($msg);
    if (str_contains($m, 'hvir')) return 'hvir';
    if (str_contains($m, 'component')) return 'part';
    if (str_contains($m, 'carton') && str_contains($m, 'match')) return 'carton';
    if (str_contains($m, 'already scanned') || str_contains($m, 'duplicate')) return 'dup';
    if (str_contains($m, 'length')) return 'length';
    return 'other';
}

/** refused scans of the period by day, model and message */
function sc_false_sql(): string
{
    return "SELECT CONVERT(char(10), CAST(f.ErrorDateTime AS DATE), 23) AS d, f.MMId AS mm, f.ErrorMessage AS msg, COUNT(*) AS n, COUNT(DISTINCT f.FalseBarcode) AS u
            FROM dbo.Tab_FalseScan f
            WHERE f.ErrorDateTime >= CAST(:s AS DATE) AND f.ErrorDateTime < DATEADD(DAY, 1, CAST(:e AS DATE))
            GROUP BY CAST(f.ErrorDateTime AS DATE), f.MMId, f.ErrorMessage";
}

/** the last refused scans of the period (newest first) */
function sc_recent_sql(int $limit): string
{
    $limit = max(1, min(1000, $limit));
    return "SELECT TOP $limit f.FSId AS id, CONVERT(char(19), f.ErrorDateTime, 120) AS t, f.MMId AS mm, f.FalseBarcode AS code, f.ErrorMessage AS msg
            FROM dbo.Tab_FalseScan f
            WHERE f.ErrorDateTime >= CAST(:s AS DATE) AND f.ErrorDateTime < DATEADD(DAY, 1, CAST(:e AS DATE))
            ORDER BY f.FSId DESC";
}

/** good scans of the period: all, serials, serials with their carton linked (id range from with_scan_ids) */
function sc_scans_sql(array $range): array
{
    [$idSql, $idP] = scan_id_sql($range);
    return ["SELECT COUNT(*) AS n, COUNT(DISTINCT s.ProductBarcode) AS serials,
                    SUM(CASE WHEN ISNULL(LTRIM(RTRIM(s.CartonBarcode)), '') <> '' AND ISNULL(LTRIM(RTRIM(s.ProductBarcode)), '') <> '' THEN 1 ELSE 0 END) AS linked
             FROM dbo.ScanStatus s
             WHERE (s.Status IS NULL OR LTRIM(RTRIM(UPPER(s.Status))) <> 'FALSE')
               AND s.ScanDate >= CAST(:s AS DATE) AND s.ScanDate < DATEADD(DAY, 1, CAST(:e AS DATE))" . $idSql, $idP];
}

/** model names of the ids met */
function sc_models_sql(array $ids): string
{
    $ids = array_values(array_unique(array_map('intval', $ids)));
    return $ids ? 'SELECT m.MMId AS mm, m.Model AS model FROM dbo.Tab_ModelMaster m WHERE m.MMId IN (' . implode(',', $ids) . ')' : '';
}

/** the answer of one line: totals by kind, by model, by day, the last refused scans, the good scans */
function sc_shape(int $line, array $false, array $scans, array $models, array $recent): array
{
    $name = fn($mm) => (string)($models[(int)$mm] ?? ('Model ' . (int)$mm));
    $cats = array_fill_keys(array_keys(SC_CATS), 0);
    $byModel = []; $byDay = []; $msgs = [];
    $total = 0;
    foreach ($false as $r) {
        $n = (int)$r['n']; $c = sc_cat((string)$r['msg']); $total += $n; $cats[$c] += $n;
        $m = $name($r['mm']);
        $byModel[$m] ??= ['model' => $m, 'n' => 0] + array_fill_keys(array_keys(SC_CATS), 0);
        $byModel[$m]['n'] += $n; $byModel[$m][$c] += $n;
        $byDay[$r['d']] ??= ['d' => $r['d'], 'n' => 0] + array_fill_keys(array_keys(SC_CATS), 0);
        $byDay[$r['d']]['n'] += $n; $byDay[$r['d']][$c] += $n;
        $k = trim((string)$r['msg']);
        $msgs[$k] ??= ['msg' => $k, 'cat' => $c, 'n' => 0];
        $msgs[$k]['n'] += $n;
    }
    usort($byModel, fn($a, $b) => $b['n'] <=> $a['n']);
    ksort($byDay);
    usort($msgs, fn($a, $b) => $b['n'] <=> $a['n']);
    return [
        'line' => (string)$line, 'ok' => true,
        'scans' => ['n' => (int)($scans['n'] ?? 0), 'serials' => (int)($scans['serials'] ?? 0), 'linked' => (int)($scans['linked'] ?? 0)],
        'refused' => $total, 'cats' => $cats, 'catNames' => SC_CATS,
        'messages' => array_values($msgs), 'models' => array_slice(array_values($byModel), 0, 30), 'days' => array_values($byDay),
        'recent' => array_map(fn($r) => ['id' => (string)$r['id'], 't' => (string)$r['t'], 'model' => $name($r['mm']), 'code' => (string)$r['code'], 'msg' => trim((string)$r['msg']), 'cat' => sc_cat((string)$r['msg'])], $recent),
    ];
}
