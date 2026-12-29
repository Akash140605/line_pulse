<?php
/**
 * budget.php (16-12-2026, plant: "Budget Expenses Nov26 Revised.xlsx yeh dal do … sb department ka ek tab bna kr sb manage kro").
 * The plant's monthly manpower budget (store 'budget'): per month the departments (head count per category, wage and OT
 * rates, OT hours), working days, extras, the "till date" actual amounts, the loading plan and the salary rate card.
 * The figures are worked out on the page (frontend/src/utils/budget.js); this file only keeps them. The plan: the admin, or a login
 * with the page Budget plan (19-12-2026, the Budget only login).
 *
 * GET                                   → { ok, doc: { months: { 'YYYY-MM': {...} }, log: [...] } }   (admin / page bdlive)
 * GET ?depts=YYYY-MM                    → { ok, month, depts: [{ id, name, plant, cats }] }   (no money; page bdentry)
 * GET ?entries=1&from&to                → { ok, entries: { 'date|dept': { date, dept, deptName, rows: [{ cat, qty, start, end }], note, by, at } } }
 * 26-12-2026 — the department flow (lib/deptflow.php): the sheet is uploaded in one place, a department sees its own people
 * GET ?my=1                             → { ok, mgr, depts: [ids], waiting }   what this login looks after (any login)
 * GET ?mine=YYYY-MM                     → { ok, dates, people, reqs, checks, depts, at }   its people and their days (no money)
 * GET ?flow=1                           → { ok, reqs, checks }   every transfer and checked day (admin / budget login)
 * GET ?access=1                         → { ok, users }   departments of the logins (admin)
 * POST { action: 'access', user, depts }                  → the departments of a login (admin)
 * POST { action: 'treq', codes, to, date, why }           → ask for a transfer (moved when the other department receives it; at once only by one login of both)
 * POST { action: 'tdo', id, do: accept|reject|cancel }    → answer it
 * POST { action: 'check', date, dept, on, note }          → the department checked its day (note: what is wrong)
 * POST { action: 'entry' }              → closed since 26-12-2026 (the daily manpower entry)
 * POST { action: 'save', month, data }   → keep one month (whole month replaced)
 * POST { action: 'delete', month }       → remove one month
 * GET ?att=YYYY-MM                      → { ok, att }   the attendance sheet of the month as head counts (page bdlive)
 * POST { action: 'att', month, att, persons } → keep the month's attendance sheet (19-12-2026; admin / page bdlive): the head
 *                                          counts per group · category · day (store budget_att) and every person's punches
 *                                          (store budget_attp_YYYYMM: dates + [code, name, company, dept, sub, desig, cadre, cat,
 *                                          doj, [shift, in, out, total, status, ot] a day]); each upload adds a revision to the
 *                                          month: who joined, left, changed department, which punches changed (utils/attendance.js)
 * GET ?attp=YYYY-MM                     → { ok, dates, rows }   every person's punches of the month (page bdlive)
 * GET ?mis=YYYY-MM                      → { ok, master, month }   HR's MIS (26-12-2026): BASIC / scheme / department of every person (store budget_mis)
 *                                          and HR's own days and OT hours of the month (store budget_mis_YYYYMM) (page bdlive)
 * POST { action: 'mis', month, to, people, file, total } → keep an uploaded MIS (admin / page bdlive): the month replaced, the master merged by code
 * POST { action: 'misp', key, b, da, hra, con, tl, dept, n, code, co } → one person's pay in the MIS master (a new person, a changed BASIC)
 * GET ?people=1                         → { ok, people: { code: {...} }, log }   the people of every budget department (24-12-2026)
 * POST { action: 'people', set: [{ code, …fields }], what } → keep / change people (merge by code; act false = left, never removed)
 *                                          fields: name, company, dept, sub, desig, cadre, cat, doj, pd (26-12-2026: the plant's own department name), bd, act
 *                                          (admin, page Budget plan / Budget vs actual / Manpower entry; store budget_people)
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/deptflow.php';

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
// 19-12-2026 (plant: "budget only me to sb aana chahiye"): a management login with the page "Budget plan" (budget) keeps the plan too
$canPlan = $isAdmin || ($role === 'management' && in_array('budget', $pages, true));
$canLive = $canPlan || ($role === 'management' && in_array('bdlive', $pages, true));
$canEntry = $isAdmin || ($role === 'management' && (in_array('bdentry', $pages, true) || in_array('bdlive', $pages, true)));
$isMgr = $isAdmin || $canLive;   // 26-12-2026: sees every department and uploads the sheet
$myDepts = $role === 'management' ? df_depts(store_read('budget_access'), (string)($me['user'] ?? '')) : [];
$ymd = '/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/';
if ($body === null) {
    if (isset($_GET['my'])) {   // 26-12-2026: does this login look after departments (its menu asks)
        $n = 0;
        if ($isMgr || $myDepts) foreach ((array)(store_read('budget_flow')['req'] ?? []) as $r) if (is_array($r) && df_may($r, 'accept', $isMgr ? null : $myDepts)) $n++;
        echo json_encode(['ok' => true, 'mgr' => $isMgr, 'admin' => $isAdmin, 'depts' => $myDepts, 'waiting' => $n], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['mine'])) {   // 26-12-2026: the people of its departments and their days
        if (!$myDepts) store_fail(403, 'No department is given to this login. The admin gives it in Attendance & people → Users & departments.');
        $m = (string)$_GET['mine'];
        if (!preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $m)) store_fail(400, 'mine must be YYYY-MM');
        $a = store_read('budget_attp_' . str_replace('-', '', $m)); $dates = array_values(array_map('strval', (array)($a['dates'] ?? [])));
        $f = store_read('budget_flow');
        $ck = array_filter((array)($f['checks'] ?? []), fn($k) => substr((string)$k, 0, 7) === $m && in_array(substr((string)$k, 11), $myDepts, true), ARRAY_FILTER_USE_KEY);
        echo json_encode(['ok' => true, 'depts' => $myDepts, 'dates' => $dates, 'at' => $a['at'] ?? null, 'people' => df_people((array)(store_read('budget_people')['people'] ?? []), (array)($a['rows'] ?? []), $dates, $myDepts, substr(ems_now(), 0, 10)),
            'reqs' => df_reqs((array)($f['req'] ?? []), $myDepts), 'checks' => (object)$ck], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['flow'])) {
        if (!$isMgr) store_fail(403, 'Only the admin or the budget login sees every department.');
        $f = store_read('budget_flow');
        echo json_encode(['ok' => true, 'reqs' => df_reqs((array)($f['req'] ?? []), null), 'checks' => (object)($f['checks'] ?? [])], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['access'])) {
        if (!$isAdmin) store_fail(403, 'Only the admin sees the departments of the logins.');
        echo json_encode(['ok' => true, 'users' => (object)(store_read('budget_access')['users'] ?? [])], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['entries'])) {   // the daily manpower entries of a period
        if (!$canEntry) store_fail(403, 'This login cannot see the manpower entries.');
        $from = (string)($_GET['from'] ?? ''); $to = (string)($_GET['to'] ?? '');
        if (!preg_match($ymd, $from) || !preg_match($ymd, $to) || $from > $to) store_fail(400, 'from / to needed');
        $all = (array)(store_read('budget_daily')['entries'] ?? []);
        $out = array_filter($all, fn($e) => is_array($e) && ($e['date'] ?? '') >= $from && ($e['date'] ?? '') <= $to);
        echo json_encode(['ok' => true, 'entries' => (object)$out], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['depts'])) {   // the departments of the month in force (names and categories, no money) — for the entry page
        if (!$canEntry && !$myDepts) store_fail(403, 'This login cannot see the departments.');
        $m = (string)$_GET['depts'];
        $months = (array)(store_read('budget')['months'] ?? []);
        ksort($months);
        $pick = null; foreach ($months as $k => $v) if ($k <= $m) $pick = $v;
        if ($pick === null && $months) $pick = reset($months);
        // 24-12-2026: with the head count of each category (no money) — the people list shows plan vs people
        $d = $pick ? array_map(fn($x) => ['id' => $x['id'], 'name' => $x['name'], 'plant' => $x['plant'] ?? '', 'cats' => array_values(array_map(fn($c) => (string)($c['label'] ?? ''), (array)($x['cols'] ?? []))),
            'qty' => array_values(array_map(fn($c) => is_numeric($c['qty'] ?? null) ? (float)$c['qty'] : 0, (array)($x['cols'] ?? [])))], (array)($pick['depts'] ?? [])) : null;
        echo json_encode(['ok' => true, 'month' => $pick['month'] ?? null, 'depts' => $d], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['people'])) {   // 24-12-2026: the people of every budget department (names, no money)
        if (!$isMgr) store_fail(403, 'This login sees only the people of its own departments.');   // 26-12-2026
        $pp = store_read('budget_people');
        echo json_encode(['ok' => true, 'people' => (object)($pp['people'] ?? []), 'log' => array_slice((array)($pp['log'] ?? []), -30), 'at' => $pp['at'] ?? null], JSON_UNESCAPED_UNICODE); exit;
    }
    if (!$canLive) store_fail(403, 'Only the admin (or a login with the page Budget vs actual) can see the budget.');
    if (isset($_GET['att'])) {   // 19-12-2026: the attendance sheet of a month
        $m = (string)$_GET['att'];
        if (!preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $m)) store_fail(400, 'att must be YYYY-MM');
        $a = store_read('budget_att')['months'][$m] ?? null;
        echo json_encode(['ok' => true, 'att' => $a], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['attmonths'])) {   // 19-12-2026: the months that have an attendance sheet
        $ms = array_keys((array)(store_read('budget_att')['months'] ?? [])); sort($ms);
        echo json_encode(['ok' => true, 'months' => $ms], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['rules'])) {   // 21-12-2026: shift master + HR wage rates (null = the defaults of the app)
        echo json_encode(['ok' => true, 'rules' => store_read('budget_rules') ?: null], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['attp'])) {   // 19-12-2026: every person's punches of a month
        $m = (string)$_GET['attp'];
        if (!preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $m)) store_fail(400, 'attp must be YYYY-MM');
        $p = store_read('budget_attp_' . str_replace('-', '', $m));
        echo json_encode(['ok' => true, 'dates' => $p['dates'] ?? [], 'rows' => $p['rows'] ?? []], JSON_UNESCAPED_UNICODE); exit;
    }
    if (isset($_GET['mis'])) {   // 26-12-2026: HR's MIS of a month and the BASIC / scheme / department of every person
        $m = (string)$_GET['mis'];
        if (!preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $m)) store_fail(400, 'mis must be YYYY-MM');
        $x = store_read('budget_mis'); $d = store_read('budget_mis_' . str_replace('-', '', $m));
        echo json_encode(['ok' => true, 'master' => (object)($x['people'] ?? []), 'at' => $x['at'] ?? null, 'month' => !empty($d['people']) ? $d : null], JSON_UNESCAPED_UNICODE); exit;
    }
    $send(store_read('budget'));
}

$who = (string)($me['user'] ?? 'admin');
$now = ems_now();
$act0 = (string)($body['action'] ?? '');
if ($act0 === 'entry') store_fail(410, 'The daily manpower entry is closed: the attendance sheet is uploaded in one place (Attendance & people). Reload the page.');   // 26-12-2026
if ($act0 === 'access') {   // 26-12-2026: which departments a login looks after (admin)
    if (!$isAdmin) store_fail(403, 'Only the admin gives departments to a login.');
    $u = trim((string)($body['user'] ?? ''));
    if ($u === '' || mb_strlen($u) > 60 || preg_match('/[\x00-\x1F<>]/u', $u)) store_fail(400, 'Login needed');
    $ds = df_ids($body['depts'] ?? []);
    $d = store_update('budget_access', function (array $d) use ($u, $ds, $who, $now) {
        $d['users'] = is_array($d['users'] ?? null) ? $d['users'] : [];
        if ($ds) $d['users'][$u] = ['depts' => $ds, 'by' => $who, 'at' => $now]; else unset($d['users'][$u]);
        $d['log'] = array_slice(array_merge((array)($d['log'] ?? []), [['at' => $now, 'by' => $who, 'user' => $u, 'depts' => $ds]]), -200);
        return $d;
    });
    echo json_encode(['ok' => true, 'users' => (object)$d['users']], JSON_UNESCAPED_UNICODE); exit;
}
if (in_array($act0, ['treq', 'tdo', 'check'], true)) {   // 26-12-2026: the department flow — a transfer asked for / answered, a day checked
    if (!$isMgr && !$myDepts) store_fail(403, 'No department is given to this login. The admin gives it in Attendance & people → Users & departments.');
    $mine = $isMgr ? null : $myDepts;
    $has = fn(string $b) => $mine === null || in_array($b, $mine, true);
    $by = (string)($me['display'] ?? $who); $today = substr($now, 0, 10);
    $cut = fn($v, int $max) => mb_substr(trim(str_replace(["\r", "\n", "\t"], ' ', (string)$v)), 0, $max);
    if ($act0 === 'check') {
        $date = (string)($body['date'] ?? ''); $dept = (string)($body['dept'] ?? '');
        if (!preg_match($ymd, $date) || $date > $today) store_fail(400, 'Day not right');
        if (!preg_match(DF_ID, $dept) || !$has($dept)) store_fail(403, 'This department is not given to this login.');
        $on = !empty($body['on']); $note = $cut($body['note'] ?? '', 300);
        store_update('budget_flow', function (array $d) use ($date, $dept, $on, $note, $by, $who, $now, $today) {
            $C = is_array($d['checks'] ?? null) ? $d['checks'] : [];
            $old = date('Y-m-d', strtotime($today . ' -400 days'));
            $C = array_filter($C, fn($k) => substr((string)$k, 0, 10) >= $old, ARRAY_FILTER_USE_KEY);
            if ($on) $C["$date|$dept"] = ['by' => $by, 'user' => $who, 'at' => $now, 'note' => $note]; else unset($C["$date|$dept"]);
            $d['checks'] = $C; return $d;
        });
    } elseif ($act0 === 'treq') {
        $to = (string)($body['to'] ?? ''); $date = (string)($body['date'] ?? $today); $why = $cut($body['why'] ?? '', 120);
        $codes = array_values(array_unique(array_filter(array_map('strval', array_slice((array)($body['codes'] ?? []), 0, 500)), fn($c) => (bool)preg_match('/^[A-Za-z0-9_.\/-]{1,30}$/', $c))));
        if (!$codes || !preg_match(DF_ID, $to)) store_fail(400, 'People and the new department are needed');
        if (!preg_match($ymd, $date) || $date > $today || $date < date('Y-m-d', strtotime($today . ' -31 days'))) store_fail(400, 'The date must be today or in the last 31 days');
        $P = (array)(store_read('budget_people')['people'] ?? []); $byFrom = [];
        foreach ($codes as $c) {
            $p = $P[$c] ?? null;
            if (!is_array($p) || ($p['act'] ?? true) === false) store_fail(400, "$c is not in the people list");
            $f = (string)($p['bd'] ?? '');
            if (!$has($f)) store_fail(403, "$c is not in a department of this login.");
            if ($f === $to) store_fail(400, "$c is already in that department");
            $byFrom[$f][] = $c;
        }
        // 26-12-2026 (plant: "jis department me jayega wahan receive bhi karna padega"): every transfer is received by the other
        // department — also one the admin / budget login makes; only a login that looks after both moves at once
        if ($mine !== null && $has($to)) {
            store_update('budget_people', function (array $d) use ($codes, $to, $date, $why, $by, $who, $now) {
                [$d['people'], $done] = df_move((array)($d['people'] ?? []), $codes, null, $to, $date, $why, $by, $now);
                $d['at'] = $now;
                $d['log'] = array_slice(array_merge((array)($d['log'] ?? []), [['at' => $now, 'by' => $by, 'user' => $who, 'what' => 'transfer ' . count($done) . ' → ' . $to . ($why !== '' ? " ($why)" : ''), 'n' => count($done), 'new' => 0]]), -200);
                return $d;
            });
        } else {
            try {
                store_update('budget_flow', function (array $d) use ($byFrom, $P, $to, $date, $why, $by, $who, $now) {
                    $R = is_array($d['req'] ?? null) ? $d['req'] : [];
                    foreach ($R as $r) if (($r['status'] ?? '') === 'wait') foreach ($byFrom as $cs) if ($x = array_intersect($cs, (array)($r['codes'] ?? []))) throw new InvalidArgumentException(reset($x) . ' already has a transfer waiting');
                    foreach ($byFrom as $f => $cs) {
                        $id = bin2hex(random_bytes(6));
                        $R[$id] = ['id' => $id, 'codes' => $cs, 'names' => array_map(fn($c) => (string)($P[$c]['name'] ?? ''), $cs), 'from' => (string)$f, 'to' => $to, 'date' => $date, 'why' => $why, 'by' => $by, 'user' => $who, 'at' => $now, 'status' => 'wait'];
                    }
                    if (count($R) > DF_REQ_MAX) { uasort($R, fn($a, $b) => strcmp((string)$a['at'], (string)$b['at'])); $R = array_slice($R, -DF_REQ_MAX, null, true); }
                    $d['req'] = $R; return $d;
                });
            } catch (InvalidArgumentException $e) { store_fail(400, $e->getMessage()); }
        }
    } else {   // tdo: accept · reject · cancel
        $id = (string)($body['id'] ?? ''); $do = (string)($body['do'] ?? ''); $note = $cut($body['note'] ?? '', 120);
        if (!in_array($do, ['accept', 'reject', 'cancel'], true)) store_fail(400, 'accept, reject or cancel');
        $R = null;
        $setSt = function (string $st, int $n = 0) use ($id, $do, $mine, $by, $who, $now, $note, &$R) {
            store_update('budget_flow', function (array $d) use ($id, $do, $mine, $by, $who, $now, $note, $st, $n, &$R) {
                $r = $d['req'][$id] ?? null;
                if ($st !== 'wait' && $n === 0 && (!is_array($r) || !df_may($r, $do, $mine))) throw new InvalidArgumentException('This transfer is already answered, or it is not for this login. Reload.');
                $R = $r;
                $d['req'][$id] = $st === 'wait' ? array_diff_key(array_merge($r, ['status' => 'wait']), ['doneBy' => 1, 'doneAt' => 1, 'note' => 1]) : array_merge($r, ['status' => $st, 'doneBy' => $by, 'doneUser' => $who, 'doneAt' => $now, 'note' => $note] + ($n ? ['moved' => $n] : []));
                return $d;
            });
        };
        try { $setSt(['accept' => 'done', 'reject' => 'no', 'cancel' => 'off'][$do]); }   // taken first, so two answers at once cannot both count
        catch (InvalidArgumentException $e) { store_fail(409, $e->getMessage()); }
        if ($do === 'accept') {
            try {
                store_update('budget_people', function (array $d) use ($R, $by, $who, $now) {
                    [$d['people'], $done] = df_move((array)($d['people'] ?? []), (array)$R['codes'], (string)$R['from'], (string)$R['to'], (string)$R['date'], (string)$R['why'], $R['by'] . ' → ' . $by, $now);
                    $d['at'] = $now;
                    $d['log'] = array_slice(array_merge((array)($d['log'] ?? []), [['at' => $now, 'by' => $by, 'user' => $who, 'what' => 'transfer accepted: ' . count($done) . ' ' . $R['from'] . ' → ' . $R['to'], 'n' => count($done), 'new' => 0]]), -200);
                    return $d;
                });
            } catch (Throwable $e) { $setSt('wait'); throw $e; }
        }
    }
    echo json_encode(['ok' => true, 'reqs' => df_reqs((array)(store_read('budget_flow')['req'] ?? []), $mine)], JSON_UNESCAPED_UNICODE); exit;
}
if ($act0 === 'people') {   // 24-12-2026: keep / change the people of the departments (import of a sheet, a hand change)
    if (!$isMgr) store_fail(403, 'This login cannot change the department people.');
    $cut = fn($v, int $max) => mb_substr(trim(str_replace(["\r", "\n", "\t"], ' ', (string)$v)), 0, $max);
    $set = (array)($body['set'] ?? []);
    if (count($set) > 5000) store_fail(400, 'Too many people in one save (5000 at most).');
    // 26-12-2026: pd = the department in the plant's own words (LINE-1, Logistics, App Store … — the plant's list of people);
    // a person the list could not place in one budget department (Logistics → which line / warehouse) keeps it, so the pages
    // offer the right departments
    $F = ['name' => 80, 'company' => 80, 'dept' => 40, 'sub' => 40, 'desig' => 60, 'cadre' => 40, 'cat' => 30, 'doj' => 20, 'pd' => 40];
    $clean = [];
    foreach ($set as $r) {
        if (!is_array($r)) continue;
        $code = $cut($r['code'] ?? '', 30);
        if ($code === '' || !preg_match('/^[A-Za-z0-9_.\/-]{1,30}$/', $code)) continue;
        $x = ['code' => $code];
        foreach ($F as $k => $mx) if (array_key_exists($k, $r)) $x[$k] = $cut($r[$k], $mx);
        if (array_key_exists('bd', $r)) { $bd = (string)$r['bd']; $x['bd'] = preg_match('/^[A-Za-z0-9_-]{1,30}$/', $bd) ? $bd : ''; }
        if (array_key_exists('act', $r)) $x['act'] = (bool)$r['act'];
        // 24-12-2026 (plant: "people transfer krna ho ek department se dushre me"): a department change keeps its date and reason
        if (isset($r['mdate']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$r['mdate'])) $x['_mdate'] = (string)$r['mdate'];
        if (isset($r['why'])) $x['_why'] = $cut($r['why'], 120);
        $clean[] = $x;
    }
    if (!$clean) store_fail(400, 'Nobody to keep (every row needs a PAYCODE).');
    $what = $cut($body['what'] ?? 'change', 120);
    $by = (string)($me['display'] ?? $who);
    $d = store_update('budget_people', function (array $d) use ($clean, $what, $by, $who, $now) {
        $P = is_array($d['people'] ?? null) ? $d['people'] : [];
        $nNew = 0;
        foreach ($clean as $x) {
            $old = is_array($P[$x['code']] ?? null) ? $P[$x['code']] : null;
            if (!$old) $nNew++;
            $mdate = $x['_mdate'] ?? substr($now, 0, 10); $why = $x['_why'] ?? ''; unset($x['_mdate'], $x['_why']);
            $rec = array_merge($old ?: ['act' => true, 'bd' => ''], $x, ['by' => $by, 'at' => $now]);
            // a person already in the list who changes department: the transfer is kept with the person (last 30)
            if ($old && array_key_exists('bd', $x) && (string)($old['bd'] ?? '') !== (string)$x['bd'] && (string)($old['bd'] ?? '') !== '') {
                $mv = is_array($old['moves'] ?? null) ? $old['moves'] : [];
                $mv[] = ['from' => (string)$old['bd'], 'to' => (string)$x['bd'], 'date' => $mdate, 'why' => $why, 'by' => $by, 'at' => $now];
                $rec['moves'] = array_slice($mv, -30);
            }
            $P[$x['code']] = $rec;
        }
        $d['people'] = $P; $d['at'] = $now;
        $d['log'] = array_slice(array_merge((array)($d['log'] ?? []), [['at' => $now, 'by' => $by, 'user' => $who, 'what' => $what, 'n' => count($clean), 'new' => $nNew]]), -200);
        return $d;
    });
    echo json_encode(['ok' => true, 'people' => (object)$d['people'], 'log' => array_slice($d['log'], -30), 'at' => $d['at']], JSON_UNESCAPED_UNICODE); exit;
}
if ($act0 === 'misp') {   // 26-12-2026 (plant: "hum apne aap banayenge MIS"): the BASIC of one person, filled in the app
    if (!$canLive || $role === 'tv' || $role === 'view') store_fail(403, 'This login cannot change the MIS.');
    $k = (string)($body['key'] ?? '');
    if (!preg_match('/^[A-Za-z0-9_.\/-]{1,30}$/', $k)) store_fail(400, 'Paycode missing');
    $cut = fn($v, int $max) => mb_substr(trim(str_replace(["\r", "\n", "\t"], ' ', (string)$v)), 0, $max);
    $r = [];
    foreach (['b', 'da', 'hra', 'con'] as $f) { $v = $body[$f] ?? 0; if (!is_numeric($v) || $v < 0 || $v > 1e6) store_fail(400, 'The amounts must be 0 or more'); $r[$f] = round((float)$v, 2); }
    if ($r['b'] <= 0) store_fail(400, 'BASIC is needed');
    $r['tl'] = !empty($body['tl']) ? 1 : 0; $r['dept'] = $cut($body['dept'] ?? '', 40);
    $new = ['code' => $cut($body['code'] ?? $k, 30), 'n' => $cut($body['n'] ?? '', 80), 'co' => $cut($body['co'] ?? '', 80), 'gen' => '', 'plant' => 'C-8'];
    $by = (string)($me['display'] ?? $who);
    $x = store_update('budget_mis', function (array $d) use ($k, $r, $new, $by, $now) {
        $d['people'] = is_array($d['people'] ?? null) ? $d['people'] : [];
        $old = is_array($d['people'][$k] ?? null) ? $d['people'][$k] : null;
        $d['people'][$k] = array_merge($old ?: $new, $r, ['by' => $by, 'at' => $now]);
        $d['log'] = array_slice(array_merge((array)($d['log'] ?? []), [['at' => $now, 'by' => $by, 'key' => $k, 'old' => $old ? array_intersect_key($old, $r) : null, 'new' => $r]]), -300);
        return $d;
    });
    echo json_encode(['ok' => true, 'person' => $x['people'][$k]], JSON_UNESCAPED_UNICODE); exit;
}
if ($act0 === 'mis') {   // 26-12-2026: HR's MIS workbook, read on the page
    if (!$canLive || $role === 'tv' || $role === 'view') store_fail(403, 'This login cannot upload the MIS.');
    $m = (string)($body['month'] ?? ''); $to = (int)($body['to'] ?? 0);
    if (!preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $m)) store_fail(400, 'Month missing');
    $dim = (int)date('t', strtotime("$m-01"));
    if ($to < 1 || $to > $dim) store_fail(400, 'The last day of the MIS is not right');
    $cut = fn($v, int $max) => mb_substr(trim(str_replace(["\r", "\n", "\t"], ' ', (string)$v)), 0, $max);
    $num = fn($v, float $max) => is_numeric($v) ? max(0.0, min($max, round((float)$v, 2))) : 0.0;
    $in = (array)($body['people'] ?? []);
    if (!$in || count($in) > 5000) store_fail(400, 'No people in the MIS (or more than 5000)');
    $P = []; $Q = [];
    foreach ($in as $k => $r) {
        $k = (string)$k;
        if (!is_array($r) || !preg_match('/^[A-Za-z0-9_.\/-]{1,30}$/', $k)) continue;
        $dp = [];
        foreach (array_slice((array)($r['dp'] ?? []), 0, 31) as $x) if (is_array($x) && (int)($x[0] ?? 0) >= 1 && (int)$x[0] <= $dim && $cut($x[1] ?? '', 40) !== '') $dp[] = [(int)$x[0], $cut($x[1], 40)];
        $w = $o = [];
        for ($i = 0; $i < $to; $i++) { $w[] = $num($r['w'][$i] ?? 0, 1); $o[] = $num($r['o'][$i] ?? 0, 24); }
        $P[$k] = ['code' => $cut($r['code'] ?? $k, 30), 'n' => $cut($r['n'] ?? '', 80), 'co' => $cut($r['co'] ?? '', 80), 'gen' => $cut($r['gen'] ?? '', 10), 'b' => $num($r['b'] ?? 0, 1e6), 'da' => $num($r['da'] ?? 0, 1e6),
            'hra' => $num($r['hra'] ?? 0, 1e6), 'con' => $num($r['con'] ?? 0, 1e6), 'tl' => !empty($r['tl']) ? 1 : 0, 'plant' => $cut($r['plant'] ?? '', 20), 'dept' => $dp ? $dp[count($dp) - 1][1] : ''];
        $Q[$k] = ['w' => $w, 'o' => $o, 'dp' => $dp];
    }
    if (!$P) store_fail(400, 'No people in the MIS');
    $head = ['file' => $cut($body['file'] ?? '', 120), 'by' => (string)($me['display'] ?? $who), 'at' => $now];
    $key = 'budget_mis_' . str_replace('-', '', $m);
    $d = store_update($key, function (array $d) use ($m, $to, $Q, $head, $body, $num) {
        $log = array_slice(array_merge((array)($d['log'] ?? []), [$head + ['to' => $to, 'people' => count($Q)]]), -30);
        return ['month' => $m, 'to' => $to, 'people' => $Q, 'total' => $num($body['total'] ?? 0, 1e10)] + $head + ['log' => $log];
    });
    $x = store_update('budget_mis', function (array $d) use ($P, $head) { $d['people'] = array_replace(is_array($d['people'] ?? null) ? $d['people'] : [], $P); $d['at'] = $head['at']; $d['by'] = $head['by']; return $d; });
    echo json_encode(['ok' => true, 'master' => (object)$x['people'], 'at' => $x['at'], 'month' => $d], JSON_UNESCAPED_UNICODE); exit;
}
if ($act0 === 'rules') {   // 21-12-2026: the shift master (Zeustech Shift Mapping) and the HR wage rates — replaces them
    if (!$canPlan) store_fail(403, 'Only the admin or a login with the page Budget plan can change the rules.');
    $cut = fn($v, int $max) => mb_substr(trim(str_replace(["\r", "\n"], ' ', (string)$v)), 0, $max);
    $num = fn($v, $max) => is_numeric($v) ? max(0.0, min($max, round((float)$v, 2))) : 0.0;
    $shifts = [];
    foreach (array_slice((array)($body['shifts'] ?? []), 0, 200) as $r) {
        if (!is_array($r) || $cut($r['code'] ?? '', 20) === '') continue;
        $o = [];
        foreach ($r as $k => $v) if (is_string($k) && preg_match('/^[a-zA-Z0-9]{1,20}$/', $k)) $o[$k] = is_bool($v) ? $v : (is_numeric($v) ? $num($v, 1e6) : $cut($v, 40));
        $shifts[] = $o;
    }
    $wages = [];
    foreach (array_slice((array)($body['wages'] ?? []), 0, 12) as $w) {
        if (!is_array($w) || $cut($w['cat'] ?? '', 30) === '') continue;
        $wages[] = ['cat' => $cut($w['cat'], 30), 'month' => $num($w['month'] ?? 0, 1e6)];
    }
    $rec = ['shifts' => $shifts, 'wages' => $wages, 'days' => $num($body['days'] ?? 30, 31) ?: 30, 'otX' => $num($body['otX'] ?? 2, 5) ?: 2,
        'file' => $cut($body['file'] ?? '', 120), 'by' => $who, 'at' => $now];
    store_update('budget_rules', fn() => $rec);
    echo json_encode(['ok' => true, 'rules' => $rec], JSON_UNESCAPED_UNICODE); exit;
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
                $days[$d][$c] = ['p' => $num($o['p'] ?? 0), 'mis' => $num($o['mis'] ?? 0), 'a' => $num($o['a'] ?? 0), 'off' => $num($o['off'] ?? 0), 'hrs' => $num($o['hrs'] ?? 0), 'ot' => $num($o['ot'] ?? 0), 'wo' => $num($o['wo'] ?? 0)];
            }
            $dates[$d] = true;
        }
        $groups["$dept|$sub"] = ['dept' => $dept, 'sub' => $sub, 'heads' => (int)$num($g['heads'] ?? 0), 'cats' => (object)$gc, 'days' => (object)$days];
    }
    if (!$groups) store_fail(400, 'No people in the sheet for this month');
    ksort($dates); $ds = array_keys($dates);
    $rec = ['month' => $m, 'file' => $cut($body['file'] ?? '', 120), 'people' => (int)$num($in['people'] ?? 0), 'dates' => $ds, 'from' => $ds[0] ?? null, 'to' => end($ds) ?: null,
        'groups' => $groups, 'by' => (string)($me['display'] ?? $who), 'user' => $who, 'at' => $now];
    // every person's punches (19-12-2026), cleaned: dates of the month, one day cell per date
    $pd = array_values(array_filter(array_map('strval', (array)($body['pdates'] ?? [])), fn($d) => preg_match($ymd, $d) && substr($d, 0, 7) === $m));
    $prow = []; $seen = [];
    $sc = fn($v, int $max) => mb_substr(trim(preg_replace('/\s+/u', ' ', (string)$v)), 0, $max);
    foreach (array_slice((array)($body['persons'] ?? []), 0, 5000) as $r) {
        if (!is_array($r) || count($r) < 10) continue;
        $code = $sc($r[0], 20); if ($code === '' || isset($seen[$code])) continue; $seen[$code] = 1;
        $days = [];
        foreach (array_keys($pd) as $i) {
            $v = $r[9][$i] ?? null;
            $days[] = is_array($v) && count($v) >= 6 ? [$sc($v[0], 8), $sc($v[1], 8), $sc($v[2], 8), $sc($v[3], 8), strtoupper($sc($v[4], 8)), $num($v[5])] : null;
        }
        $prow[] = [$code, $sc($r[1], 60), $sc($r[2], 60), $sc($r[3], 60), $sc($r[4], 60), $sc($r[5], 40), $sc($r[6], 30), in_array($r[7], $cats, true) ? $r[7] : 'Unskilled', $sc($r[8], 12), $days];
    }
    $pkey = 'budget_attp_' . str_replace('-', '', $m);
    $old = $prow ? store_read($pkey) : [];
    // the revision: what changed against the sheet kept before (joined, left, moved department, punches changed)
    $rev = ['at' => $now, 'by' => (string)($me['display'] ?? $who), 'file' => $rec['file'], 'from' => $rec['from'], 'to' => $rec['to'], 'people' => count($prow) ?: $rec['people'], 'first' => empty($old['rows'])];
    if ($prow && !empty($old['rows'])) {
        $od = (array)($old['dates'] ?? []); $oi = array_flip($od);
        $om = []; foreach ((array)$old['rows'] as $r) if (is_array($r)) $om[(string)$r[0]] = $r;
        $nm = []; foreach ($prow as $r) $nm[$r[0]] = $r;
        $joined = []; $left = []; $moved = []; $changed = []; $nCh = 0;
        foreach ($nm as $c => $r) {
            if (!isset($om[$c])) { $joined[] = [$c, $r[1], $r[4]]; continue; }
            $o = $om[$c];
            if (($o[3] ?? '') !== $r[3] || ($o[4] ?? '') !== $r[4]) $moved[] = [$c, $r[1], ($o[4] ?? '') . ' (' . ($o[3] ?? '') . ')', $r[4] . ' (' . $r[3] . ')'];
            elseif (($o[7] ?? '') !== $r[7]) $moved[] = [$c, $r[1], (string)($o[7] ?? ''), $r[7]];
            foreach ($pd as $i => $d) {
                if (!isset($oi[$d])) continue;
                $a = $o[9][$oi[$d]] ?? null; $b = $r[9][$i] ?? null;
                $ka = $a ? "{$a[4]}|{$a[1]}|{$a[2]}|" . (float)$a[5] : ''; $kb = $b ? "{$b[4]}|{$b[1]}|{$b[2]}|" . (float)$b[5] : '';
                if ($ka !== $kb) { $nCh++; if (count($changed) < 300) $changed[] = [$c, $r[1], $d, $a ? [$a[4], $a[1], $a[2], $a[5]] : null, $b ? [$b[4], $b[1], $b[2], $b[5]] : null]; }
            }
        }
        foreach ($om as $c => $o) if (!isset($nm[$c])) $left[] = [$c, (string)($o[1] ?? ''), (string)($o[4] ?? '')];
        $rev += ['newDays' => array_values(array_diff($pd, $od)), 'joined' => array_slice($joined, 0, 300), 'left' => array_slice($left, 0, 300), 'moved' => array_slice($moved, 0, 300),
            'changed' => $changed, 'nJoined' => count($joined), 'nLeft' => count($left), 'nMoved' => count($moved), 'nChanged' => $nCh];
    }
    if ($prow) store_update($pkey, fn() => ['month' => $m, 'dates' => $pd, 'rows' => $prow, 'at' => $now]);
    store_update('budget_att', function (array $d) use ($m, $rec, $rev) {
        $d['months'] = is_array($d['months'] ?? null) ? $d['months'] : [];
        $revs = (array)($d['months'][$m]['revs'] ?? []);
        array_unshift($revs, $rev);
        $d['months'][$m] = $rec + ['revs' => array_slice($revs, 0, 40)];
        return $d;
    });
    $rec['revs'] = (store_read('budget_att')['months'][$m]['revs'] ?? []);
    echo json_encode(['ok' => true, 'att' => $rec], JSON_UNESCAPED_UNICODE); exit;
}
if (!$canPlan) store_fail(403, 'Only the admin or a login with the page Budget plan can change the budget.');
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
        if (in_array($d['woff'] ?? '', ['rot', 'sun'], true)) $row['woff'] = $d['woff'];   // 29-12-2026: weekly off by rotation (runs 7 days) or on Sunday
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
