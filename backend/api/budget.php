<?php
/**
 * budget.php (16-12-2026, plant: "Budget Expenses Nov26 Revised.xlsx yeh dal do … sb department ka ek tab bna kr sb manage kro").
 * The plant's monthly manpower budget (store 'budget'): per month the departments (head count per category, wage and OT
 * rates, OT hours), working days, extras, the "till date" actual amounts, the loading plan and the salary rate card.
 * The figures are worked out on the page (frontend/src/utils/budget.js); this file only keeps them. Admin only (wages).
 *
 * GET                                   → { ok, doc: { months: { 'YYYY-MM': {...} }, log: [...] } }
 * POST { action: 'save', month, data }   → keep one month (whole month replaced)
 * POST { action: 'delete', month }       → remove one month
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('admin');
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';

$body = store_begin();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$send = function (array $doc) { echo json_encode(['ok' => true, 'doc' => $doc + ['months' => [], 'log' => []]], JSON_UNESCAPED_UNICODE); exit; };
if ($body === null) $send(store_read('budget'));

$who = (string)($me['user'] ?? 'admin');
$now = ems_now();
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
