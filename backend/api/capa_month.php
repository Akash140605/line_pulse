<?php
/**
 * capa_month.php (14-12-2026, plant: "ppt generate ho proper or monthly capa ka tab bnao").
 * The CAPA text of the Monthly CAPA deck that the plant writes over the RCA register's text (store 'capa_month'):
 * one record per "Category|DEFECT" — cause (why-why), action, responsibility, status / date.
 *
 * GET                                        → { ok, doc: { edits: { key: { cause, action, resp, status, by, at } }, log: [...] } }
 * POST { action: 'save', key, edit }          → save one (an empty edit removes it: the RCA register's text again)
 * Any login may read; a TV screen or a view-only login may not change.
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
$send = function (array $doc) { echo json_encode(['ok' => true, 'doc' => $doc + ['edits' => [], 'log' => []]], JSON_UNESCAPED_UNICODE); exit; };

if ($body === null) $send(store_read('capa_month'));

$role = (string)($me['role'] ?? '');
if ($role === 'tv' || $role === 'view') store_fail(403, 'This login cannot change the CAPA text.');
$act = (string)($body['action'] ?? '');
if ($act !== 'save') store_fail(400, 'Unknown action');
$key = trim((string)($body['key'] ?? ''));
if ($key === '' || mb_strlen($key) > 200 || !preg_match('/^[^|]{1,60}\|[^|]{1,140}$/u', $key)) store_fail(400, 'key missing');
$in = is_array($body['edit'] ?? null) ? $body['edit'] : [];
$clean = [];
foreach (['cause' => 4000, 'action' => 4000, 'resp' => 200, 'status' => 200] as $f => $max) {
    $v = trim(str_replace("\r", '', (string)($in[$f] ?? '')));
    if ($v !== '') $clean[$f] = mb_substr($v, 0, $max);
}
// 14-12-2026 (plant: "yahan se photo lgane update ka do"): before / after photos of the improvement (files.php ids, at most 2)
if (is_array($in['photos'] ?? null)) {
    $ph = [];
    foreach ($in['photos'] as $p) {
        if (!is_array($p) || !preg_match('/^[a-f0-9]{24}$/', (string)($p['id'] ?? ''))) continue;
        $ph[] = ['id' => (string)$p['id'], 'name' => mb_substr((string)($p['name'] ?? 'photo.jpg'), 0, 120), 'type' => mb_substr((string)($p['type'] ?? 'image/jpeg'), 0, 40),
            'tag' => in_array($p['tag'] ?? '', ['before', 'after'], true) ? $p['tag'] : 'before'];
        if (count($ph) >= 2) break;
    }
    if ($ph) $clean['photos'] = $ph;
}
$who = (string)($me['user'] ?? 'admin');
$now = ems_now();
$send(store_update('capa_month', function (array $d) use ($key, $clean, $who, $now) {
    $d['edits'] = is_array($d['edits'] ?? null) ? $d['edits'] : [];
    if ($clean) $d['edits'][$key] = $clean + ['by' => $who, 'at' => $now];
    else unset($d['edits'][$key]);
    $log = is_array($d['log'] ?? null) ? $d['log'] : [];
    array_unshift($log, ['at' => $now, 'by' => $who, 'key' => $key, 'what' => $clean ? 'saved' : 'cleared']);
    $d['log'] = array_slice($log, 0, 200);
    return $d;
}));
