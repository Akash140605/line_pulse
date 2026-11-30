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
$_SERVER['SERVER_PORT'] = '8080'; ok('target is this web server', tunnel_target() === 'http://localhost:8080');
$_SERVER['SERVER_PORT'] = 'abc'; ok('a bad port falls back to 8080', tunnel_target() === 'http://localhost:8080');
$st = ['hostname' => 'mes.example.com', 'mode' => 'named', 'startedAt' => '2026-11-30 22:00:00', 'by' => 'admin'];
$s = tunnel_status_of($st, ['token' => $t], true, null, true, 'http://localhost:8080');
ok('status never carries the token', !str_contains(json_encode($s), $t) && $s['hasToken'] === true && $s['url'] === 'https://mes.example.com', $s);
$s = tunnel_status_of($st, [], false, null, true, 'http://localhost:8080');
ok('not running: no mode, no address', $s['mode'] === null && $s['url'] === null && $s['ours'] === false && $s['startedAt'] === '', $s);
$s = tunnel_status_of(['mode' => 'quick', 'startedAt' => 'x'], [], true, 'a https://quiet-river.trycloudflare.com b', true, 'http://localhost:8080');
ok('quick tunnel started here: address from its log', $s['url'] === 'https://quiet-river.trycloudflare.com' && $s['mode'] === 'quick');
$s = tunnel_status_of(['mode' => 'quick'], [], true, 'https://old.trycloudflare.com', true, 'http://localhost:8080');
ok('a cloudflared started outside the panel: running, but no mode and no address claimed', $s['running'] && !$s['ours'] && $s['mode'] === null && $s['url'] === null, $s);
ok('watchdog: off unless started from the panel', tunnel_keep_plan([], [], false) === 'off' && tunnel_keep_plan(['keep' => false, 'mode' => 'quick'], [], false) === 'off');
ok('watchdog: running → nothing to do', tunnel_keep_plan(['keep' => true, 'mode' => 'quick'], [], true) === 'running');
ok('watchdog: stopped by itself → quick again', tunnel_keep_plan(['keep' => true, 'mode' => 'quick'], [], false) === 'start-quick');
ok('watchdog: named with its token → named again; without the token → quick', tunnel_keep_plan(['keep' => true, 'mode' => 'named'], ['token' => $t], false) === 'start-named' && tunnel_keep_plan(['keep' => true, 'mode' => 'named'], [], false) === 'start-quick');
ok('address from the tunnel\'s own status port', tunnel_host_from_status('{"hostname":"Santa-Oregon-Test.trycloudflare.com"}') === 'santa-oregon-test.trycloudflare.com');
ok('anything else on that port is not an address', tunnel_host_from_status('{"hostname":"evil.example.com"}') === null && tunnel_host_from_status('{"hostname":""}') === null && tunnel_host_from_status('not json') === null && tunnel_host_from_status('{"hostname":"a.trycloudflare.com/x"}') === null);
$s = tunnel_status_of([], [], true, null, true, 'http://localhost:8080', 'santa-oregon-test.trycloudflare.com');
ok('a quick tunnel started outside the panel still shows its address', $s['url'] === 'https://santa-oregon-test.trycloudflare.com' && $s['mode'] === 'quick' && $s['ours'] === false, $s);
echo $fail ? "tunnel_test: $fail FAILED\n" : "tunnel_test: ALL OK\n";
exit($fail ? 1 : 0);
