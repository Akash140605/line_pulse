<?php
/** 13-12-2026 — the production server asks the development server for a line it cannot reach (lib/peer.php).
 *  Pure parts only: no network, no database, no store. php tests/peer_test.php */
declare(strict_types=1);
require_once __DIR__ . '/../lib/peer.php';
$fail = 0;
function ok(string $n, bool $c, $x = null): void { global $fail; if ($c) echo "ok   $n\n"; else { $fail++; echo "FAIL $n" . ($x !== null ? ' — ' . json_encode($x) : '') . "\n"; } }
$K = str_repeat('ab12', 12);

ok('a good peer request: plant network, GET, the key, all_lines', peer_request_ok($K, $K, 'GET', 'all_lines.php', true));
ok('wrong key refused', !peer_request_ok($K . 'x', $K, 'GET', 'all_lines.php', true));
ok('no key made on this server (the host) refused', !peer_request_ok('', '', 'GET', 'all_lines.php', true) && !peer_request_ok('short', 'short', 'GET', 'all_lines.php', true));
ok('from outside the plant refused', !peer_request_ok($K, $K, 'GET', 'all_lines.php', false));
ok('a change (POST) refused', !peer_request_ok($K, $K, 'POST', 'all_lines.php', true));
ok('another script refused (users, settings …)', !peer_request_ok($K, $K, 'GET', 'auth.php', true) && !peer_request_ok($K, $K, 'GET', 'ole.php', true));

$q = peer_query(['start' => '2026-12-01', 'end' => '2026-12-07', 'cmin' => '1', 'lineOnly' => '9', 'refresh' => '1', 'x' => ['a']], 3);
parse_str($q, $p);
ok('the query: the period and settings, one line, nothing else', $p === ['start' => '2026-12-01', 'end' => '2026-12-07', 'cmin' => '1', 'lineOnly' => '3'], $p);

ok('pick: the good row of the line', peer_pick_row(['lines' => [['line' => '2', 'ok' => true, 'daily' => [1]]]], 2)['daily'] === [1]);
ok('pick: the peer could not read it either → nothing', peer_pick_row(['lines' => [['line' => '2', 'ok' => false]]], 2) === null);
ok('pick: another line or junk → nothing', peer_pick_row(['lines' => [['line' => '1', 'ok' => true]]], 2) === null && peer_pick_row('x', 2) === null && peer_pick_row(['error' => 'Please log in.'], 2) === null);

$GLOBALS['EMS_PEER_CFG'] = null;
ok('the development server itself (no config/release.php) never asks', peer_line_row('all_lines.php', ['start' => '2026-12-01', 'end' => '2026-12-01'], 1) === null);

$GLOBALS['EMS_PEER_CFG'] = ['api' => 'http://192.168.2.111:8080/ems-dashboard/backend/api/', 'key' => $K, 'host' => '192.168.2.111'];
$seen = [];
$GLOBALS['PEER_HTTP'] = function ($url, $key) use (&$seen) { $seen[] = [$url, $key]; return json_encode(['lines' => [['line' => '4', 'ok' => true, 'daily' => [['d' => '2026-12-12', 'q' => 900]], 'backup' => ['upTo' => '2026-12-12 18:25:34', 'syncedAt' => '2026-12-12 18:26:12']]]]); };
$r = peer_line_row('all_lines.php', ['start' => '2026-12-12', 'end' => '2026-12-12'], 4);
ok('the host gets the line from the development server, marked peer + backup', $r && $r['peer'] === '192.168.2.111' && $r['backup']['kind'] === 'peer' && $r['backup']['upTo'] === '2026-12-12 18:25:34' && $r['daily'][0]['q'] === 900, $r);
ok('asked with the key, at all_lines.php of the development server, for that line', $seen && str_starts_with($seen[0][0], 'http://192.168.2.111:8080/ems-dashboard/backend/api/all_lines.php?') && str_contains($seen[0][0], 'lineOnly=4') && $seen[0][1] === $K, $seen);
$GLOBALS['PEER_HTTP'] = fn () => null;
ok('development server not reachable → nothing (the snapshot / "not answering" as before)', peer_line_row('all_lines.php', ['start' => '2026-12-12', 'end' => '2026-12-12'], 4) === null);
$_SERVER['HTTP_X_EMS_PEER'] = $K; $GLOBALS['PEER_HTTP'] = function () { throw new RuntimeException('must not be asked'); };
ok('a peer request is never passed on again (no loop)', peer_line_row('all_lines.php', ['start' => '2026-12-12', 'end' => '2026-12-12'], 4) === null);
unset($_SERVER['HTTP_X_EMS_PEER']);

echo $fail ? "\n$fail FAILED\n" : "\nall passed\n";
exit($fail ? 1 : 0);
