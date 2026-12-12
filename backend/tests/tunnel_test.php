<?php
/** 30-11-2026 — the pure parts of the tunnel management: nothing is started or stopped, and the store is NOT touched
 *  (the store is in the application database on the plant PC — a test must never write there). php tests/tunnel_test.php */
declare(strict_types=1);
require_once __DIR__ . '/../lib/tunnel.php';
$fail = 0;
function ok(string $n, bool $c, $x = null): void { global $fail; if ($c) echo "ok   $n\n"; else { $fail++; echo "FAIL $n" . ($x !== null ? ' — ' . json_encode($x) : '') . "\n"; } }

ok('the address of a quick tunnel is the last one in the log', tunnel_url_from_log("INF Requesting new quick Tunnel\n|  https://Old-One-Two.trycloudflare.com  |\nlater https://extension-puzzle-uncle-student.trycloudflare.com ok") === 'https://extension-puzzle-uncle-student.trycloudflare.com');
ok('a log without an address', tunnel_url_from_log("INF Starting tunnel\nERR failed") === null);
ok('another host is not taken for the address', tunnel_url_from_log('see https://evil.example.com/trycloudflare.com') === null);
$t = str_repeat('eyJhIjoiYWJj', 12) . '-_=.';
ok('a token: one long word of letters, digits, - _ = .', tunnel_token_ok($t));
ok('a token with a space, a quote or a command is refused', !tunnel_token_ok($t . ' & calc') && !tunnel_token_ok($t . '"') && !tunnel_token_ok('short') && !tunnel_token_ok(null) && !tunnel_token_ok($t . "\n"));
ok('host name cleaned', tunnel_host_clean(' HTTPS://Mes.Example.com/ ') === 'mes.example.com');
ok('not a host name', tunnel_host_clean('mes example.com') === '' && tunnel_host_clean('localhost') === '' && tunnel_host_clean('a.b;rm') === '' && tunnel_host_clean('') === '');
ok('quick tunnel arguments', tunnel_args('quick', 'L', 'http://localhost:8080') === ['tunnel', '--no-autoupdate', '--logfile', 'L', '--url', 'http://localhost:8080']);
ok('named tunnel arguments carry no token', tunnel_args('named', 'L', 'http://localhost:8080') === ['tunnel', '--no-autoupdate', '--logfile', 'L', 'run']);
$_SERVER['SERVER_PORT'] = '8080'; ok('the tunnel leads to the remote door (8090), never to the plant port', tunnel_target() === 'http://localhost:8090');
$st = ['hostname' => 'mes.example.com', 'mode' => 'named', 'startedAt' => '2026-11-30 22:00:00', 'by' => 'admin'];
$s = tunnel_status_of($st, ['token' => $t], true, null, true, 'http://localhost:8080');
ok('status never carries the token', !str_contains(json_encode($s), $t) && $s['hasToken'] === true && $s['url'] === 'https://mes.example.com', $s);
$s = tunnel_status_of($st, [], false, null, true, 'http://localhost:8080');
ok('not running: no mode, no address', $s['mode'] === null && $s['url'] === null && $s['ours'] === false && $s['startedAt'] === '', $s);
$s = tunnel_status_of(['mode' => 'quick', 'startedAt' => 'x'], [], true, 'a https://quiet-river.trycloudflare.com b', true, 'http://localhost:8080');
ok('quick tunnel started here: address from its log', $s['url'] === 'https://quiet-river.trycloudflare.com' && $s['mode'] === 'quick');
$s = tunnel_status_of(['mode' => 'quick'], [], false, 'https://old.trycloudflare.com', true, 'http://localhost:8090');
ok('own process gone: not running, no address claimed', !$s['running'] && !$s['ours'] && $s['mode'] === null && $s['url'] === null, $s);
ok('watchdog: off unless started from the panel', tunnel_keep_plan([], [], false) === 'off' && tunnel_keep_plan(['keep' => false, 'mode' => 'quick'], [], false) === 'off');
ok('watchdog: running → nothing to do', tunnel_keep_plan(['keep' => true, 'mode' => 'quick'], [], true) === 'running');
ok('watchdog: stopped by itself → quick again', tunnel_keep_plan(['keep' => true, 'mode' => 'quick'], [], false) === 'start-quick');
// 05-12-2026: a quick tunnel that runs but lost Cloudflare (link dead) is started again after 3 minutes
ok('stuck quick tunnel: connected → ok, nothing kept', tunnel_stuck_plan(true, 1000, 2000) === ['ok', null]);
ok('stuck quick tunnel: first seen not connected → wait, the time kept', tunnel_stuck_plan(false, null, 5000) === ['wait', 5000]);
ok('stuck quick tunnel: not connected for 2 min → still wait', tunnel_stuck_plan(false, 5000, 5120) === ['wait', 5000]);
ok('stuck quick tunnel: not connected for 3 min → still wait (12-12-2026: 5 min now)', tunnel_stuck_plan(false, 5000, 5180) === ['wait', 5000]);
ok('stuck quick tunnel: not connected for 5 min → restart', tunnel_stuck_plan(false, 5000, 5300) === ['restart', 5000]);
ok('DNS down: no restart after 5 min — the same link comes back by itself', tunnel_stuck_plan(false, 5000, 5300, 300, false) === ['wait', 5000]);
ok('DNS down for 30 min: a new tunnel anyway', tunnel_stuck_plan(false, 5000, 6800, 300, false) === ['restart', 5000]);
ok('DNS down but connected: ok', tunnel_stuck_plan(true, 5000, 6800, 300, false) === ['ok', null]);
ok('watchdog: named with its token → named again; without the token → quick', tunnel_keep_plan(['keep' => true, 'mode' => 'named'], ['token' => $t], false) === 'start-named' && tunnel_keep_plan(['keep' => true, 'mode' => 'named'], [], false) === 'start-quick');
ok('address from the tunnel\'s own status port', tunnel_host_from_status('{"hostname":"Santa-Oregon-Test.trycloudflare.com"}') === 'santa-oregon-test.trycloudflare.com');
ok('anything else on that port is not an address', tunnel_host_from_status('{"hostname":"evil.example.com"}') === null && tunnel_host_from_status('{"hostname":""}') === null && tunnel_host_from_status('not json') === null && tunnel_host_from_status('{"hostname":"a.trycloudflare.com/x"}') === null);
$s = tunnel_status_of([], [], false, null, true, 'http://localhost:8090', 'santa-oregon-test.trycloudflare.com', 1);
ok('a quick tunnel started outside the panel: counted as another one, its address shown', $s['running'] && $s['others'] === 1 && $s['url'] === 'https://santa-oregon-test.trycloudflare.com' && $s['ours'] === false, $s);
$s = tunnel_status_of(['mode' => 'quick', 'startedAt' => 'x'], [], true, 'https://mine.trycloudflare.com', true, 'http://localhost:8090', 'other.trycloudflare.com', 1);
ok('own tunnel and another one: the address is the own one', $s['url'] === 'https://mine.trycloudflare.com' && $s['ours'] && $s['others'] === 1, $s);
ok('a process number that is not a number is never alive', !tunnel_pid_alive('abc') && !tunnel_pid_alive(-5) && !tunnel_pid_alive(0));
ok('remote door, saving switched off: only login / log out and activity notes', store_remote_may_post('auth.php', false) && store_remote_may_post('activity.php', false) && !store_remote_may_post('ole.php', false) && !store_remote_may_post('rca.php', false));
ok('remote door, saving switched on: the app\'s data may be saved', store_remote_may_post('ole.php', true) && store_remote_may_post('rca.php', true) && store_remote_may_post('files.php', true));
ok('the tunnel itself is never managed from outside', !store_remote_may_post('tunnel.php', true) && !store_remote_may_post('tunnel.php', false));
ok('remote door: a PC may always send its own place (geo.php, 09-12-2026)', store_remote_may_post('geo.php', false));
echo $fail ? "tunnel_test: $fail FAILED\n" : "tunnel_test: ALL OK\n";
exit($fail ? 1 : 0);
