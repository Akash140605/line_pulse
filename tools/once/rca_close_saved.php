<?php
// 17-12-2026 (plant: "saved aur closed alag mat karo, saved hata kar close kar do"): Daily CAPA RCAs (rework / reject /
// loss / stop) saved as 'submitted' with the sheet's boxes filled — 6M, 3 whys, root cause, corrective action,
// responsibility, target date — are closed.
//   php rca_close_saved.php          → dry run (the list)
//   php rca_close_saved.php --apply  → backup of the RCA store, then those RCAs are closed
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require_once __DIR__ . '/../backend/lib/store.php';
require_once __DIR__ . '/../backend/lib/clock.php';
$t = fn($v) => trim((string)($v ?? ''));
$full = function (array $r) use ($t): bool {
    $ws = array_filter(array_map($t, (array)($r['whys'] ?? [])), fn($w) => $w !== '');
    return in_array($r['kind'] ?? '', ['rework', 'reject', 'loss', 'stop'], true) && ($r['status'] ?? '') !== 'closed'
        && $t($r['cat'] ?? '') !== '' && $t($r['owner'] ?? '') !== '' && $t($r['targetDate'] ?? '') !== ''
        && count($ws) >= 3 && $t($r['rootCause'] ?? '') !== '' && $t($r['action'] ?? '') !== '';
};
$now = store_read('ole_rca', ['items' => []]);
$keys = [];
foreach (($now['items'] ?? []) as $k => $r) if (is_array($r) && $full($r)) $keys[] = $k;
echo count($now['items'] ?? []), " RCAs · saved (filled) but not closed: ", count($keys), "\n";
foreach ($keys as $k) echo "   $k · ", $now['items'][$k]['kind'] ?? '', "\n";
if (!in_array('--apply', $argv, true)) { echo "Dry run — nothing saved.\n"; exit; }
if (!$keys) { echo "Nothing to close.\n"; exit; }
$bk = __DIR__ . '/ole_rca_backup_' . date('Ymd_His') . '.json';
file_put_contents($bk, json_encode($now, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
$at = ems_now();
store_update('ole_rca', function (array $d) use ($keys, $full, $at) {
    $l = $d['items'] ?? [];
    foreach ($keys as $k) if (isset($l[$k]) && $full($l[$k])) $l[$k] = ['status' => 'closed', 'closeDate' => substr($at, 0, 10), 'closedBy' => 'auto (saved = closed)', 'closedAt' => $at] + $l[$k];
    return ['items' => $l];
}, ['items' => []]);
$c = 0; foreach ((store_read('ole_rca', ['items' => []])['items'] ?? []) as $k => $r) if (in_array($k, $keys, true) && ($r['status'] ?? '') === 'closed') $c++;
echo "Closed: $c · backup $bk\n";
