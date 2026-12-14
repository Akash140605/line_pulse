<?php
/**
 * skill_matrix.php (14-12-2026, plant: "skill compliance ka tab — isko manage karna, update karna"). The skill matrices
 * (store 'skill_matrix'): { matrices: { id: { id, name, title, asOf, skills: [{k, name, group}], emps: [{ id, name, code,
 * stage, qual, exp, req: {k: 0..4}, pres: {k: 0..4}, level?, note? }], history: [{ month, at, by, pct, n, people: {id: pct}}],
 * updatedBy, updatedAt } }, log: [...] }.
 *
 * GET                                   → { ok, doc }
 * POST { action: 'save', matrix }        → admin, or a management login that fills entries (oleEdit)
 * POST { action: 'delete', id }          → admin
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
$send = function (array $doc) { echo json_encode(['ok' => true, 'doc' => $doc + ['matrices' => [], 'log' => []]], JSON_UNESCAPED_UNICODE); exit; };
if ($body === null) $send(store_read('skill_matrix'));

$role = (string)($me['role'] ?? '');
$isAdmin = $role === 'admin';
if (!$isAdmin && !($role === 'management' && !empty($me['oleEdit']))) store_fail(403, 'Only the admin or a login that fills entries can change the skill matrix.');
$who = (string)($me['user'] ?? 'admin');
$now = ems_now();
$txt = fn($v, int $max) => mb_substr(trim((string)preg_replace('/[\x00-\x1F\x7F<>]+/u', ' ', strip_tags((string)$v))), 0, $max);
$id = fn($v) => preg_match('/^[A-Za-z0-9_-]{1,40}$/', (string)$v) ? (string)$v : '';
$lv = fn($v) => max(0, min(4, (int)$v));

$act = (string)($body['action'] ?? '');
if ($act === 'save') {
    $m = is_array($body['matrix'] ?? null) ? $body['matrix'] : store_fail(400, 'matrix missing');
    $mid = $id($m['id'] ?? '') ?: store_fail(400, 'matrix id missing');
    $skills = [];
    foreach (array_slice((array)($m['skills'] ?? []), 0, 60) as $s) {
        $k = $id($s['k'] ?? ''); if ($k === '') continue;
        $skills[] = ['k' => $k, 'name' => $txt($s['name'] ?? $k, 40), 'group' => in_array($s['group'] ?? '', ['Critical', 'Technical'], true) ? $s['group'] : 'Technical'];
    }
    $keys = array_column($skills, 'k');
    $emps = [];
    foreach (array_slice((array)($m['emps'] ?? []), 0, 500) as $e) {
        $eid = $id($e['id'] ?? ''); if ($eid === '') continue;
        $req = []; $pres = [];
        foreach ($keys as $k) { $req[$k] = $lv($e['req'][$k] ?? 4); $pres[$k] = $lv($e['pres'][$k] ?? 0); }
        $row = ['id' => $eid, 'name' => $txt($e['name'] ?? '', 60), 'code' => $txt($e['code'] ?? '', 20), 'stage' => $txt($e['stage'] ?? '', 60), 'qual' => $txt($e['qual'] ?? '', 40),
            'exp' => is_numeric($e['exp'] ?? null) ? round((float)$e['exp'], 1) : null, 'req' => $req, 'pres' => $pres];
        if (in_array($e['level'] ?? '', ['Highly Skilled', 'Skilled', 'Semi Skilled', 'Trainee'], true)) $row['level'] = $e['level'];
        if (($n = $txt($e['note'] ?? '', 300)) !== '') $row['note'] = $n;
        if (($r = (string)($e['reviewed'] ?? '')) !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $r)) $row['reviewed'] = $r;
        if ($row['name'] === '') continue;
        $emps[] = $row;
    }
    $hist = [];
    foreach (array_slice((array)($m['history'] ?? []), -36) as $h) {
        if (!preg_match('/^\d{4}-\d{2}$/', (string)($h['month'] ?? ''))) continue;
        $people = [];
        foreach ((array)($h['people'] ?? []) as $pid => $pc) if ($id($pid) !== '' && is_numeric($pc)) $people[$pid] = (int)$pc;
        $hist[] = ['month' => $h['month'], 'at' => $txt($h['at'] ?? '', 20), 'by' => $txt($h['by'] ?? '', 40), 'pct' => is_numeric($h['pct'] ?? null) ? (int)$h['pct'] : null, 'n' => (int)($h['n'] ?? 0), 'people' => $people];
    }
    $clean = ['id' => $mid, 'name' => $txt($m['name'] ?? $mid, 40), 'title' => $txt($m['title'] ?? '', 80), 'asOf' => preg_match('/^\d{4}-\d{2}$/', (string)($m['asOf'] ?? '')) ? $m['asOf'] : substr($now, 0, 7),
        'skills' => $skills, 'emps' => $emps, 'history' => $hist, 'updatedBy' => $who, 'updatedAt' => $now];
    $send(store_update('skill_matrix', function (array $d) use ($mid, $clean, $who, $now, $body) {
        $d['matrices'] = is_array($d['matrices'] ?? null) ? $d['matrices'] : [];
        $d['matrices'][$mid] = $clean;
        $log = is_array($d['log'] ?? null) ? $d['log'] : [];
        array_unshift($log, ['at' => $now, 'by' => $who, 'matrix' => $mid, 'what' => mb_substr((string)($body['what'] ?? 'saved'), 0, 200)]);
        $d['log'] = array_slice($log, 0, 300);
        return $d;
    }));
}
if ($act === 'delete') {
    if (!$isAdmin) store_fail(403, 'Only the admin can delete a skill matrix.');
    $mid = $id($body['id'] ?? '');
    $send(store_update('skill_matrix', function (array $d) use ($mid, $who, $now) { unset($d['matrices'][$mid]); $log = $d['log'] ?? []; array_unshift($log, ['at' => $now, 'by' => $who, 'matrix' => $mid, 'what' => 'deleted']); $d['log'] = array_slice($log, 0, 300); return $d; }));
}
store_fail(400, 'Unknown action');
