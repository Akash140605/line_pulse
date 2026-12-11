<?php
/**
 * mntline.php (11-12-2026, plant: "breakdown jo line pr fill kr rhy hain woh maintenance me aaye — jo solve nhi ho rhy woh
 * dikhte rahen"). The maintenance answer to a stop a LINE wrote (Loss entry, department Maintenance): solved or not, what
 * was done, by whom. Store 'mnt_line_bd': { items: { key: {status, action, by, at} } }; key = date|line|hour|reason|n.
 * The line's Loss entry itself is never changed.
 *
 * GET                                       → { ok, items, can }
 * POST { action: 'solve', key, note }       → marked solved (admin or the maintenance login)
 * POST { action: 'reopen', key }            → back to open
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/ui.php';

$isAdmin = ($me['role'] ?? 'admin') === 'admin' || PHP_SAPI === 'cli';
$own = array_values(array_map('strval', (array)($me['pages'] ?? [])));
if (!$own && ($me['role'] ?? '') === 'management') {
    $mv = ui_clean(store_read('ui_settings'))['management']['pages'] ?? [];
    $own = array_values(array_map(fn($p) => (string)$p['id'], array_filter($mv, fn($p) => !empty($p['on']))));
}
$can = $isAdmin || (($me['role'] ?? '') === 'management' && !empty($me['oleEdit']) && array_intersect(['maint', 'mntsys', 'kpimnt'], $own));

$body = store_begin();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($body === null) { echo json_encode(['ok' => true, 'items' => (object)(store_read('mnt_line_bd')['items'] ?? []), 'can' => (bool)$can], JSON_UNESCAPED_UNICODE); exit; }
if (!$can) store_fail(403, 'Only the admin or the maintenance login (page Maintenance + fill entries) can answer a line breakdown.');
$key = (string)($body['key'] ?? '');
if (!preg_match('/^\d{4}-\d{2}-\d{2}\|\d{1,2}\|\d{1,2}\|.{1,120}\|\d{1,3}$/u', $key)) store_fail(400, 'Which entry?');
$act = (string)($body['action'] ?? '');
$who = (string)($me['user'] ?? 'admin'); $now = ems_now();
$note = mb_substr(trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', (string)($body['note'] ?? ''))), 0, 300);
if ($act === 'solve') $fn = function (array $d) use ($key, $note, $who, $now) { $d['items'][$key] = ['status' => 'solved', 'action' => $note, 'by' => $who, 'at' => $now]; return $d; };
elseif ($act === 'reopen') $fn = function (array $d) use ($key) { unset($d['items'][$key]); return $d; };
else store_fail(400, 'Unknown action');
$d = store_update('mnt_line_bd', function (array $d) use ($fn) { $d['items'] = (array)($d['items'] ?? []); $d = $fn($d); if (count($d['items']) > 5000) $d['items'] = array_slice($d['items'], -5000, null, true); return $d; });
echo json_encode(['ok' => true, 'items' => (object)$d['items'], 'can' => true], JSON_UNESCAPED_UNICODE);
