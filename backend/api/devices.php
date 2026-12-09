<?php
/**
 * devices.php — the PC & IP map of the admin (09-12-2026, lib/seen.php).
 * GET  (admin)  → { seen: [{ip, user, display, role, ua, remote, at, ago, users, hits}], map: {places, zones}, now }
 * POST (admin)  { "action": "save", "map": {places: {ip: {name, x, y, note, lat?, lon?}}, zones: [{id, name, x, y, w, h, color, lat?, lon?}], geo?: {lat, lon, zoom, style}} }
 * Only the software's own files (data/seen, store 'device_map'); the line databases are not touched.
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('admin');
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/seen.php';

$body = store_begin();
header('Cache-Control: no-store');
if ($body === null) {
    $m = store_read('device_map');
    // PCs seen before the map existed: the last login / page of every IP in the activity log (this and the last month)
    $seen = seen_list(); $have = array_flip(array_column($seen, 'ip')); $old = [];
    require_once __DIR__ . '/../lib/activity.php';
    $now = ems_time();
    foreach ([date('Y-m', $now), date('Y-m', strtotime('-1 month', $now))] as $ym) {
        $f = activity_dir() . "/$ym.jsonl"; if (!is_file($f)) continue;
        foreach (array_slice(@file($f, FILE_IGNORE_NEW_LINES) ?: [], -30000) as $l) {
            $e = json_decode($l, true); if (!is_array($e)) continue;
            $ip = preg_replace('/ \(remote\)$/', '', (string)($e['ip'] ?? '')); if ($ip === '' || isset($have[$ip]) || empty($e['user'])) continue;
            $t = (string)($e['time'] ?? '');
            if (!isset($old[$ip]) || $t > $old[$ip]['at']) $old[$ip] = ['ip' => $ip, 'user' => (string)$e['user'], 'display' => (string)($e['name'] ?? $e['display'] ?? $e['user']), 'role' => (string)($e['role'] ?? ''),
                'ua' => (string)($e['ua'] ?? ''), 'remote' => str_contains((string)($e['ip'] ?? ''), 'remote'), 'at' => $t, 'ago' => max(0, $now - (int)strtotime($t)), 'fromLog' => true];
        }
    }
    $all = array_merge($seen, array_values($old));
    usort($all, fn($a, $b) => $a['ago'] <=> $b['ago']);
    echo json_encode(['seen' => $all, 'map' => $m ? seen_map_clean($m) : null, 'now' => ems_now()], JSON_UNESCAPED_UNICODE);
    exit;
}
if (($body['action'] ?? '') !== 'save') store_fail(400, 'Unknown action');
$clean = seen_map_clean((array)($body['map'] ?? []));
$who = (string)($me['user'] ?? 'admin'); $now = ems_now();
store_update('device_map', fn(array $d) => ['places' => $clean['places'], 'zones' => $clean['zones'], 'updatedAt' => $now, 'updatedBy' => $who] + (isset($clean['geo']) ? ['geo' => $clean['geo']] : []));
echo json_encode(['ok' => true, 'map' => $clean], JSON_UNESCAPED_UNICODE);
