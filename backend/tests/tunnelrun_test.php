<?php
// 11-12-2026: each web server keeps its own tunnel process state; the shared store keeps only the shared settings
declare(strict_types=1);
$GLOBALS['EMS_STORE_DIR'] = sys_get_temp_dir() . '/ems_tunrun_' . getmypid();
$GLOBALS['EMS_APPDB_OFF'] = true;
@mkdir($GLOBALS['EMS_STORE_DIR'], 0777, true);
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/tunnel.php';
$fail = 0;
function ok($c, $t) { global $fail; echo ($c ? 'ok   ' : 'FAIL ') . $t . PHP_EOL; if (!$c) $fail++; }
// the other server's running tunnel in the shared store (a pid that is no cloudflared here)
store_update('tunnel', fn($d) => ['mode' => 'quick', 'pid' => 999999, 'keep' => true, 'startedAt' => '2026-12-11 10:00:00', 'remoteWrite' => true, 'hostname' => 'mes.example.com'], []);
$st = tunnel_state();
ok(empty($st['keep']) && !isset($st['pid']) && !isset($st['startedAt']), 'a PC that does not run that cloudflared does not take over its state');
ok(!empty($st['remoteWrite']) && $st['hostname'] === 'mes.example.com', 'the shared settings still come through');
ok(is_file(tunnel_run_file()), 'this PC\'s state is kept in its own file');
ok(tunnel_keep_plan($st, [], false) === 'off', 'the watchdog leaves it off');
tunnel_run_update(fn($d) => ['keep' => true, 'mode' => 'quick'] + $d);
ok(tunnel_keep_plan(tunnel_state(), [], false) === 'start-quick', 'switched on here: the watchdog starts a quick tunnel');
ok((int)(store_read('tunnel', [])['pid'] ?? 0) === 999999, 'the other server\'s state is not touched');
array_map('unlink', glob($GLOBALS['EMS_STORE_DIR'] . '/*')); @rmdir($GLOBALS['EMS_STORE_DIR']);
echo $fail ? "tunnelrun_test: $fail FAILED\n" : "tunnelrun_test: ALL OK\n";
exit($fail ? 1 : 0);
