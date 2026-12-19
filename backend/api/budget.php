<?php
/**
 * budget.php (16-12-2026, plant: "Budget Expenses Nov26 Revised.xlsx yeh dal do … sb department ka ek tab bna kr sb manage kro").
 * The plant's monthly manpower budget (store 'budget'): per month the departments (head count per category, wage and OT
 * rates, OT hours), working days, extras, the "till date" actual amounts, the loading plan and the salary rate card.
 * The figures are worked out on the page (frontend/src/utils/budget.js); this file only keeps them. The plan: admin only (wages).
 *
 * GET                                   → { ok, doc: { months: { 'YYYY-MM': {...} }, log: [...] } }   (admin / page bdlive)
 * GET ?depts=YYYY-MM                    → { ok, month, depts: [{ id, name, plant, cats }] }   (no money; page bdentry)
 * GET ?entries=1&from&to                → { ok, entries: { 'date|dept': { date, dept, deptName, rows: [{ cat, qty, start, end }], note, by, at } } }
 * POST { action: 'entry', date, dept, deptName, rows, note }  → a department's manpower of a day (supervisor; store 'budget_daily')
 * POST { action: 'save', month, data }   → keep one month (whole month replaced)
 * POST { action: 'delete', month }       → remove one month
 * GET ?att=YYYY-MM                      → { ok, att }   the attendance sheet of the month as head counts (page bdlive)
 * POST { action: 'att', month, att }     → keep the month's attendance sheet (19-12-2026; admin / page bdlive) — head counts
 *                                          per group · category · day, no names (utils/attendance.js parseMuster)
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';

$body = store_begin();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$send = function (array $doc) { echo json_encode(['ok' => true, 'doc' => $doc + ['months' => [], 'log' => []]], JSON_UNESCAPED_UNICODE); exit; };
// 16-12-2026 (plant: "har department se har manpower, start / ending time dalwana hai supervisor se"): who may do what
//   admin: everything · a management login with the page "Budget vs actual" (bdlive): reads the plan (rates) and the entries
//   · with the page "Manpower entry" (bdentry): reads the departments (no rates) and writes the day's entry of a department
$role = (string)($me['role'] ?? '');
$pages = (array)($me['pages'] ?? []);
$isAdmin = $role === 'admin' || PHP_SAPI === 'cli';
$canLive = $isAdmin || ($role === 'management' && in_array('bdlive', $pages, true));
$canEntry = $isAdmin || ($role === 'management' && (in_array('bdentry', $pages, true) || in_array('bdlive', $pages, true)));
$ymd = '/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/';
if ($body === null) {
    if (isset($_GET['entries'])) {   // the daily manpower entries of a period
        if (!$canEntry) store_fail(403, 'This login cannot see the manpower entries.');
        $from = (string)($_GET['from'] ?? ''); $to = (string)($_GET['to'] ?? '');
        if (!preg_match($ymd, $from) || !preg_match($ymd, $to) || $from > $to) store_fail(400, 'from / to needed');
        $all = (array)(store_read('budget_daily')['entries'] ?? []);
        $out = array_filter($all, fn($e) => is_array($e) && ($e['date'] ?? '') >= $from && ($e['date'] ?? '') <= $to);
        echo json_encode(['ok' => true, 'entries' => (object)$out], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['depts'])) {   // the departments of the month in force (names and categories, no money) — for the entry page
        if (!$canEntry) store_fail(403, 'This login cannot see the departments.');
        $m = (string)$_GET['depts'];
        $months = (array)(store_read('budget')['months'] ?? []);
        ksort($months);
        $pick = null; foreach ($months as $k => $v) if ($k <= $m) $pick = $v;
        if ($pick === null && $months) $pick = reset($months);
        $d = $pick ? array_map(fn($x) => ['id' => $x['id'], 'name' => $x['name'], 'plant' => $x['plant'] ?? '', 'cats' => array_values(array_map(fn($c) => (string)($c['label'] ?? ''), (array)($x['cols'] ?? [])))], (array)($pick['depts'] ?? [])) : null;
        echo json_encode(['ok' => true, 'month' => $pick['month'] ?? null, 'depts' => $d], JSON_UNESCAPED_UNICODE); exit;
    }
    if (!$canLive) store_fail(403, 'Only the admin (or a login with the page Budget vs actual) can see the budget.');
    if (isset($_GET['att'])) {   // 19-12-2026: the attendance sheet of a month
        $m = (string)$_GET['att'];
        if (!preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $m)) store_fail(400, 'att must be YYYY-MM');
        $a = store_read('budget_att')['months'][$m] ?? null;
        echo json_encode(['ok' => true, 'att' => $a], JSON_UNESCAPED_UNICODE); exit;
    }
    $send(store_read('budget'));
}

$who = (string)($me['user'] ?? 'admin');
$now = ems_now();
$act0 = (string)($body['action'] ?? '');
if ($act0 === 'entry') {   // one department's manpower of one day (supervisor) — replaces that day's entry of the department
    if (!$canEntry || $role === 'tv' || $role === 'view') store_fail(403, 'This login cannot write the manpower entry.');
    $date = (string)($body['date'] ?? '');
    if (!preg_match($ymd, $date)) store_fail(400, 'Date needed');
    if ($date > substr($now, 0, 10)) store_fail(400, 'A day to come cannot be written.');
    $dept = (string)($body['dept'] ?? '');
    if (!preg_match('/^[A-Za-z0-9_-]{1,30}$/', $dept)) store_fail(400, 'Department needed');
    $tm = fn($v) => preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string)$v) ? (string)$v : '';
    $rows = [];
    foreach (array_slice((array)($body['rows'] ?? []), 0, 40) as $r) {
        if (!is_array($r)) continue;
        $q = is_numeric($r['qty'] ?? null) ? max(0, min(2000, (int)$r['qty'])) : 0;
        $cat = mb_substr(trim((string)($r['cat'] ?? '')), 0, 40);
        $st = $tm($r['start'] ?? ''); $en = $tm($r['end'] ?? '');
        if ($q > 0 && ($st === '' || $en === '')) store_fail(400, "Start and end time needed for $cat");
        if ($q > 0 || $cat !== '') $rows[] = ['cat' => $cat, 'qty' => $q, 'start' => $st, 'end' => $en];
    }
    $rec = ['date' => $date, 'dept' => $dept, 'deptName' => mb_substr(trim((string)($body['deptName'] ?? '')), 0, 120), 'rows' => $rows,
        'note' => mb_substr(trim(str_replace(["\r", "\n"], ' ', (string)($body['note'] ?? ''))), 0, 300), 'by' => (string)($me['display'] ?? $who), 'user' => $who, 'at' => $now];
    $key = "$date|$dept";
    $d = store_update('budget_daily', function (array $d) use ($key, $rec, $rows) {
        $d['entries'] = is_array($d['entries'] ?? null) ? $d['entries'] : [];
        if ($rows) $d['entries'][$key] = $rec; else unset($d['entries'][$key]);
        return $d;
    });
    echo json_encode(['ok' => true, 'entry' => $d['entries'][$key] ?? null], JSON_UNESCAPED_UNICODE); exit;
}
if ($act0 === 'att') {   // 19-12-2026: the month's attendance sheet (head counts only) — replaces that month's sheet
    if (!$canLive || $role === 'tv' || $role === 'view') store_fail(403, 'This login cannot upload the attendance sheet.');
    $m = (string)($body['month'] ?? '');
    if (!preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $m)) store_fail(400, 'Month missing');
    $in = is_array($body['att'] ?? null) ? $body['att'] : store_fail(400, 'att missing');
    $cut = fn($v, int $max) => mb_substr(trim(str_replace(["\r", "\n"], ' ', (string)$v)), 0, $max);
    $num = fn($v) => is_numeric($v) ? max(0.0, min(1e6, round((float)$v, 2))) : 0.0;
    $cats = ['Unskilled', 'Semiskilled', 'Skilled', 'Team Lease'];
    $groups = []; $dates = [];
    foreach (array_slice((array)($in['groups'] ?? []), 0, 200, true) as $g) {
        if (!is_array($g)) continue;
        $dept = $cut($g['dept'] ?? '', 60); $sub = $cut($g['sub'] ?? '', 60);
        if ($dept === '' && $sub === '') continue;
        $gc = [];
        foreach ((array)($g['cats'] ?? []) as $c => $h) if (in_array($c, $cats, true)) $gc[$c] = (int)$num($h);
        $days = [];
        foreach ((array)($g['days'] ?? []) as $d => $day) {
            if (!preg_match($ymd, (string)$d) || substr((string)$d, 0, 7) !== $m || !is_array($day)) continue;
            foreach ($day as $c => $o) {
                if (!in_array($c, $cats, true) || !is_array($o)) continue;
                $days[$d][$c] = ['p' => $num($o['p'] ?? 0), 'mis' => $num($o['mis'] ?? 0), 'a' => $num($o['a'] ?? 0), 'off' => $num($o['off'] ?? 0), 'hrs' => $num($o['hrs'] ?? 0), 'ot' => $num($o['ot'] ?? 0)];
            }
            $dates[$d] = true;
        }
        $groups["$dept|$sub"] = ['dept' => $dept, 'sub' => $sub, 'heads' => (int)$num($g['heads'] ?? 0), 'cats' => (object)$gc, 'days' => (object)$days];
    }
    if (!$groups) store_fail(400, 'No people in the sheet for this month');
    ksort($dates); $ds = array_keys($dates);
    $rec = ['month' => $m, 'file' => $cut($body['file'] ?? '', 120), 'people' => (int)$num($in['people'] ?? 0), 'dates' => $ds, 'from' => $ds[0] ?? null, 'to' => end($ds) ?: null,
        'groups' => $groups, 'by' => (string)($me['display'] ?? $who), 'user' => $who, 'at' => $now];
    store_update('budget_att', function (array $d) use ($m, $rec) { $d['months'] = is_array($d['months'] ?? null) ? $d['months'] : []; $d['months'][$m] = $rec; return $d; });
    echo json_encode(['ok' => true, 'att' => $rec], JSON_UNESCAPED_UNICODE); exit;
}
if (!$isAdmin) store_fail(403, 'Only the admin can change the budget.');
$month = (string)($body['month'] ?? '');
if (!preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $month)) store_fail(400, 'Month missing');
$act = (string)($body['action'] ?? '');

$t = fn($v, int $max) => mb_substr(trim(str_replace(["\r", "\n"], ' ', (string)$v)), 0, $max);
$num = function ($v, float $lo = 0, float $hi = 1e9): float { $f = is_numeric($v) ? (float)$v : 0.0; return max($lo, min($hi, $f)); };

if ($act === 'save') {
    $in = is_array($body['data'] ?? null) ? $body['data'] : store_fail(400, 'data missing');
    $depts = [];
    foreach (array_slice((array)($in['depts'] ?? []), 0, 200) as $d) {
        if (!is_array($d)) continue;
        $cols = [];
        foreach (array_slice((array)($d['cols'] ?? []), 0, 8) as $c) {
            if (!is_array($c)) continue;
            $cols[] = ['label' => $t($c['label'] ?? '', 40), 'tag' => $t($c['tag'] ?? '', 20), 'qty' => $num($c['qty'] ?? 0, 0, 100000), 'ot' => $num($c['ot'] ?? 0, 0, 24),
                'wage' => $num($c['wage'] ?? 0), 'wDiv' => $num($c['wDiv'] ?? 30, 0, 31), 'otRate' => $num($c['otRate'] ?? 0), 'otDiv' => $num($c['otDiv'] ?? 30, 0, 31), 'otX' => $num($c['otX'] ?? 1, 0, 3)];
        }
        $name = $t($d['name'] ?? '', 120);
        if ($name === '') continue;
        $row = ['id' => preg_match('/^[A-Za-z0-9_-]{1,30}$/', (string)($d['id'] ?? '')) ? (string)$d['id'] : 'd' . count($depts), 'name' => $name, 'plant' => $t($d['plant'] ?? '', 30),
            'cols' => $cols, 'extra' => $num($d['extra'] ?? 0, -1e9), 'extraNote' => $t($d['extraNote'] ?? '', 80)];
        if (isset($d['days']) && $d['days'] !== '' && $d['days'] !== null) $row['days'] = $num($d['days'], 0, 31);
        $depts[] = $row;
    }
    $acts = [];
    foreach (array_slice((array)($in['actuals'] ?? []), 0, 10) as $a) if (is_array($a)) $acts[] = ['label' => $t($a['label'] ?? '', 80), 'amount' => $num($a['amount'] ?? 0, -1e10, 1e10)];
    $L = is_array($in['loading'] ?? null) ? $in['loading'] : [];
    $lines = [];
    foreach (array_slice((array)($L['lines'] ?? []), 0, 30) as $l) if (is_array($l)) $lines[] = ['line' => $t($l['line'] ?? '', 30), 'plant' => $t($l['plant'] ?? '', 30), 'perDay' => $num($l['perDay'] ?? 0, 0, 1e6), 'days' => $num($l['days'] ?? 0, 0, 31)];
    $sal = [];
    foreach (array_slice((array)($in['salary'] ?? []), 0, 6) as $s) {
        if (!is_array($s)) continue;
        $rows = [];
        foreach (array_slice((array)($s['rows'] ?? []), 0, 10) as $r) if (is_array($r)) $rows[] = ['cat' => $t($r['cat'] ?? '', 40), 'wage' => $num($r['wage'] ?? 0), 'ot' => $num($r['ot'] ?? 0)];
        $sal[] = ['name' => $t($s['name'] ?? '', 80), 'rows' => $rows];
    }
    $P = is_array($in['pct'] ?? null) ? $in['pct'] : [];
    $data = ['month' => $month, 'title' => $t($in['title'] ?? '', 120), 'days' => $num($in['days'] ?? 26, 0, 31), 'hrs' => $num($in['hrs'] ?? 8, 0, 24), 'otHrs' => $num($in['otHrs'] ?? 3.5, 0, 24),
        'depts' => $depts, 'actuals' => $acts, 'loading' => ['note' => $t($L['note'] ?? '', 120), 'lines' => $lines, 'monthPlan' => $num($L['monthPlan'] ?? 0), 'balance' => $num($L['balance'] ?? 0, -1e9)],
        'salary' => $sal, 'pct' => ['pf' => $num($P['pf'] ?? 13, 0, 100), 'esi' => $num($P['esi'] ?? 3.25, 0, 100), 'scW' => $num($P['scW'] ?? 4, 0, 100), 'scOt' => $num($P['scOt'] ?? 2, 0, 100)],
        'by' => $who, 'at' => $now];
    $send(store_update('budget', function (array $d) use ($month, $data, $who, $now) {
        $d['months'] = is_array($d['months'] ?? null) ? $d['months'] : [];
        $d['months'][$month] = $data;
        $log = is_array($d['log'] ?? null) ? $d['log'] : [];
        array_unshift($log, ['at' => $now, 'by' => $who, 'month' => $month, 'what' => 'saved · ' . count($data['depts']) . ' departments']);
        $d['log'] = array_slice($log, 0, 200);
        return $d;
    }));
}
if ($act === 'delete') {
    $send(store_update('budget', function (array $d) use ($month, $who, $now) {
        unset($d['months'][$month]);
        $log = is_array($d['log'] ?? null) ? $d['log'] : [];
        array_unshift($log, ['at' => $now, 'by' => $who, 'month' => $month, 'what' => 'deleted']);
        $d['log'] = array_slice($log, 0, 200);
        return $d;
    }));
}
store_fail(400, 'Unknown action');
