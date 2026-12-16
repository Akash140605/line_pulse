<?php
/**
 * fpa_audit.php (14-12-2026, plant: "FPA LPA audit ka tab bnao iske base pe" — the Process audit check sheet,
 * Doc No. DIX/WM/QAD/05). One sheet per date, line and model (store 'fpa_audit'); five rounds (s1 9–11 … s5 5–9), each
 * with its type (FPA / Process / LPA), model, marks { pointId: { r: OK|NG|NA, v: reading, n: note } }, who and when.
 * An FPA or LPA round with a result (OK / NG) is also written as an entry of KPI 23 (store kpi_rec_fpa), so the KPI
 * "FPA / LPA Audit" counts it; the entry follows the round (changed with it, removed when the round is open again).
 *
 * GET ?from=&to=                                      → { ok, docs: [...] } (default: the last 31 days)
 * POST { action: 'save', date, line, model, mmId, brand, slot, round: { type, model, marks, result }, remarks }
 * POST { action: 'remarks', key, remarks }
 * POST { action: 'check', key, undo, note }            → "Checked by" (admin or a management login), with the checker's note
 * POST { action: 'delete', key }                       → admin
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/kpi.php';

// red rows of the plant's sheet: mandatory (mark + value) — same ids as FPA_MUST in frontend/src/utils/fpaTemplate.js
const FPA_MUST = ['p13', 'p21', 'p22', 'p23', 'p25', 'p28', 'p29', 'p30', 'p33', 'p34', 'p35', 'p41', 'p43', 'p49', 'p50', 'p51', 'p57', 'p64', 'p66'];
const FPA_SLOTS = ['s1' => '9 am to 11 am', 's2' => '11 am to 1 pm', 's3' => '1 pm to 3 pm', 's4' => '3 pm to 5 pm', 's5' => '5 pm to 9 pm'];
const FPA_KEEP_DAYS = 400;

$body = store_begin();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$role = (string)($me['role'] ?? '');
$isAdmin = $role === 'admin';
$who = (string)($me['user'] ?? 'admin');
$whoName = trim((string)($me['name'] ?? $me['display'] ?? '')) ?: $who;
$now = ems_now();
$txt = fn($v, int $max) => mb_substr(trim((string)preg_replace('/[\x00-\x1F\x7F<>]+/u', ' ', strip_tags((string)$v))), 0, $max);

if ($body === null) {
    $from = (string)($_GET['from'] ?? ''); $to = (string)($_GET['to'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)) $to = ems_today();
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $from)) $from = date('Y-m-d', strtotime($to . ' -31 days'));
    $docs = array_values(array_filter(store_read('fpa_audit', ['docs' => []])['docs'] ?? [], fn($d) => is_array($d) && ($d['date'] ?? '') >= $from && ($d['date'] ?? '') <= $to && auth_line_ok((int)($d['line'] ?? 0))));
    echo json_encode(['ok' => true, 'from' => $from, 'to' => $to, 'docs' => $docs], JSON_UNESCAPED_UNICODE);
    exit;
}
if ($role === 'tv' || $role === 'view') store_fail(403, 'This login cannot fill the audit.');
$act = (string)($body['action'] ?? '');

/** the KPI 23 entry of a round: written (OK / NG) or removed (open) — returns the entry id or '' */
function fpa_kpi(array $doc, string $slot, array $round, string $whoName, string $who, string $now): string
{
    $id = preg_match('/^[a-f0-9]{12}$/', (string)($round['kpi'] ?? '')) ? (string)$round['kpi'] : '';
    $type = (string)($round['type'] ?? '');
    $res = (string)($round['result'] ?? '');
    $want = in_array($type, ['FPA', 'LPA'], true) && in_array($res, ['OK', 'NG'], true);
    if (!$want) {
        if ($id !== '') store_update('kpi_rec_fpa', function (array $d) use ($id) { $rows = $d['rows'] ?? []; unset($rows[$id]); return ['rows' => $rows]; }, ['rows' => []]);
        return '';
    }
    if ($id === '') $id = kpi_new_id();
    $row = ['id' => $id, 'date' => $doc['date'], 'line' => (int)$doc['line'], 'type' => $type,
        'trigger' => $type === 'LPA' ? 'Shift end' : ($slot === 's1' ? 'Shift start' : 'Model change'),
        'model' => mb_substr((string)($round['model'] ?? $doc['model']), 0, 120), 'result' => $res, 'approver' => mb_substr($whoName, 0, 200),
        'time' => substr($now, 11, 5), 'note' => 'Process audit sheet · ' . (FPA_SLOTS[$slot] ?? $slot), 'by' => $who, 'at' => $now, 'src' => 'fpa_audit'];
    $today = ems_today();
    store_update('kpi_rec_fpa', function (array $d) use ($row, $today) { return ['rows' => kpi_rows_put($d['rows'] ?? [], $row, $today)]; }, ['rows' => []]);
    return $id;
}
$keyOf = fn(string $date, int $line, string $model) => $date . '|' . $line . '|' . mb_strtoupper(trim($model));
$prune = function (array $docs) { $cut = date('Y-m-d', strtotime(ems_today() . ' -' . FPA_KEEP_DAYS . ' days')); return array_filter($docs, fn($d) => is_array($d) && ($d['date'] ?? '') >= $cut); };

if ($act === 'save') {
    $date = (string)($body['date'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) store_fail(400, 'Date is needed');
    $line = filter_var($body['line'] ?? null, FILTER_VALIDATE_INT);
    if ($line === false || $line < 1 || $line > KPI_LINE_MAX) store_fail(400, 'Line is needed');
    if (!auth_line_ok($line)) store_fail(403, 'This login cannot fill Line ' . $line . '.');
    $model = $txt($body['model'] ?? '', 120);
    if ($model === '') store_fail(400, 'Model is needed');
    $slot = (string)($body['slot'] ?? '');
    if (!isset(FPA_SLOTS[$slot])) store_fail(400, 'Round is needed');
    $in = is_array($body['round'] ?? null) ? $body['round'] : [];
    $type = in_array($in['type'] ?? '', ['FPA', 'Process', 'LPA'], true) ? (string)$in['type'] : 'Process';
    $marks = [];
    foreach ((array)($in['marks'] ?? []) as $pid => $m) {
        if (!preg_match('/^p\d{1,3}$/', (string)$pid) || !is_array($m)) continue;
        $r = in_array($m['r'] ?? '', ['OK', 'NG', 'NA'], true) ? (string)$m['r'] : '';
        $v = $txt($m['v'] ?? '', 60); $n = $txt($m['n'] ?? '', 200);
        if ($r === '' && $v === '' && $n === '') continue;
        $marks[(string)$pid] = array_filter(['r' => $r, 'v' => $v, 'n' => $n], fn($x) => $x !== '');
    }
    if (count($marks) > 300) store_fail(400, 'Too many check points');
    // 16-12-2026 (plant: "jo red hai woh mandatory full hona chahiye"): the red rows of the plant's sheet (Process audit Common
    // May-26) are mandatory — each needs OK / NG / NA, and OK / NG its value written. A round with marks is not saved without them
    // (emptying a round — no marks — is still allowed).
    if ($marks) {
        $miss = [];
        foreach (FPA_MUST as $pid) { $m = $marks[$pid] ?? []; $r = $m['r'] ?? ''; if ($r === '' || ($r !== 'NA' && ($m['v'] ?? '') === '')) $miss[] = $pid; }
        if ($miss) store_fail(400, count($miss) . ' red (mandatory) check point(s) not filled — mark each and write its value');
    }
    $hasNg = (bool)array_filter($marks, fn($m) => ($m['r'] ?? '') === 'NG');
    $res = $hasNg ? 'NG' : ((string)($in['result'] ?? '') === 'OK' ? 'OK' : ($marks ? 'Open' : ''));
    $key = $keyOf($date, $line, $model);
    $saved = null; $oldKpi = '';
    store_update('fpa_audit', function (array $d) use ($key, $date, $line, $model, $body, $slot, $type, $marks, $res, $in, $who, $whoName, $now, $txt, $prune, &$saved, &$oldKpi) {
        $docs = $prune(is_array($d['docs'] ?? null) ? $d['docs'] : []);
        $doc = $docs[$key] ?? ['key' => $key, 'date' => $date, 'line' => $line, 'model' => $model, 'slots' => [], 'by' => $who, 'at' => $now];
        $doc['mmId'] = $body['mmId'] ?? ($doc['mmId'] ?? null);
        if (isset($body['brand'])) $doc['brand'] = $txt($body['brand'], 80);
        if (isset($body['remarks'])) $doc['remarks'] = $txt($body['remarks'], 1000);
        $old = $doc['slots'][$slot] ?? [];
        $oldKpi = (string)($old['kpi'] ?? '');
        $round = ['type' => $type, 'model' => $txt($in['model'] ?? $model, 120) ?: $model, 'marks' => $marks, 'result' => $res, 'by' => $whoName, 'user' => $who, 'at' => $now, 'kpi' => $old['kpi'] ?? ''];
        if ($marks) $doc['slots'][$slot] = $round; else unset($doc['slots'][$slot]);
        $doc['checkedBy'] = $doc['checkedBy'] ?? ''; if (($old['marks'] ?? null) !== $marks && $doc['checkedBy'] !== '') { $doc['checkedBy'] = ''; $doc['checkedAt'] = ''; }   // changed after the check: to be checked again
        $doc['updatedBy'] = $who; $doc['updatedAt'] = $now;
        $docs[$key] = $doc; $saved = $doc;
        return ['docs' => $docs];
    }, ['docs' => []]);
    // the KPI 23 entry of the round (its own store, after the sheet is saved — never inside the other save)
    $round = $saved['slots'][$slot] ?? ['type' => '', 'result' => '', 'kpi' => $oldKpi];   // a round emptied: its KPI entry goes
    $kid = fpa_kpi($saved, $slot, $round, $whoName, $who, $now);
    if ($kid !== (string)($round['kpi'] ?? '') && isset($saved['slots'][$slot])) {
        store_update('fpa_audit', function (array $d) use ($key, $slot, $kid) { if (isset($d['docs'][$key]['slots'][$slot])) $d['docs'][$key]['slots'][$slot]['kpi'] = $kid; return $d; }, ['docs' => []]);
        $saved['slots'][$slot]['kpi'] = $kid;
    }
    echo json_encode(['ok' => true, 'doc' => $saved], JSON_UNESCAPED_UNICODE);
    exit;
}

$key = (string)($body['key'] ?? '');
$all = store_read('fpa_audit', ['docs' => []])['docs'] ?? [];
$doc = $all[$key] ?? null;
if (!$doc) store_fail(404, 'This audit sheet is not there any more.');
if (!auth_line_ok((int)$doc['line'])) store_fail(403, 'This login cannot change Line ' . (int)$doc['line'] . '.');

if ($act === 'remarks' || $act === 'check') {
    if ($act === 'check' && !$isAdmin && $role !== 'management') store_fail(403, 'Only the admin or a management login can check the audit.');
    $out = null;
    store_update('fpa_audit', function (array $d) use ($key, $act, $body, $whoName, $who, $now, $txt, &$out) {
        $docs = $d['docs'] ?? [];
        if (!isset($docs[$key])) return $d;
        if ($act === 'remarks') $docs[$key]['remarks'] = $txt($body['remarks'] ?? '', 1000);
        else if (!empty($body['undo'])) { $docs[$key]['checkedBy'] = ''; $docs[$key]['checkedAt'] = ''; }
        else { $docs[$key]['checkedBy'] = $whoName; $docs[$key]['checkedUser'] = $who; $docs[$key]['checkedAt'] = $now; $docs[$key]['checkNote'] = $txt($body['note'] ?? '', 500); }
        $docs[$key]['updatedBy'] = $who; $docs[$key]['updatedAt'] = $now;
        $out = $docs[$key];
        return ['docs' => $docs] + $d;
    }, ['docs' => []]);
    echo json_encode(['ok' => true, 'doc' => $out], JSON_UNESCAPED_UNICODE);
    exit;
}
if ($act === 'delete') {
    if (!$isAdmin) store_fail(403, 'Only the admin can delete an audit sheet.');
    foreach (($doc['slots'] ?? []) as $s => $round) if (!empty($round['kpi'])) fpa_kpi($doc, (string)$s, ['kpi' => $round['kpi']], $whoName, $who, $now);
    store_update('fpa_audit', function (array $d) use ($key) { $docs = $d['docs'] ?? []; unset($docs[$key]); return ['docs' => $docs] + $d; }, ['docs' => []]);
    echo json_encode(['ok' => true, 'removed' => $key], JSON_UNESCAPED_UNICODE);
    exit;
}
store_fail(400, 'Unknown action');
