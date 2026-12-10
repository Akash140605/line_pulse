<?php
/**
 * 10-12-2026 (plant: two servers, .111 and .162, the same entries on both): two web servers on ONE settings database.
 * A save on one server shows on the other within seconds (the revision check), not after 5 minutes; and config/appdb.php.
 * Run:  php tests/appdb_shared_test.php
 */
declare(strict_types=1);
$base = sys_get_temp_dir() . '/appdb_shared_' . getmypid();
@mkdir("$base/a", 0777, true); @mkdir("$base/b", 0777, true);
$GLOBALS['EMS_APPDB_DSN'] = 'sqlite:' . $base . '/app.db';
$GLOBALS['EMS_APPDB_DOWN_FILE'] = $base . '/down.json';
$GLOBALS['EMS_APPDB_READY_FILE'] = $base . '/ready.txt';
$GLOBALS['EMS_APPDB_CFG'] = $base . '/none.php';
require_once __DIR__ . '/../lib/store.php';
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
$on = function (string $pc) use ($base) { $GLOBALS['EMS_STORE_DIR'] = "$base/$pc"; };
$age = function (string $pc, string $name, int $s) use ($base) { @touch("$base/$pc/$name.indb", time() - $s); };

// 0) no config file: as before (this PC, Windows login, not shared)
ok('no config: localhost, not shared', [appdb_cfg()['server'], appdb_shared()], ['localhost', false]);

// 1) not shared: server B keeps its JSON copy up to 5 minutes (one web server — as before)
$on('a'); store_update('ole_entries', fn($d) => ['n' => 1]);
$on('b'); ok('B reads it', store_read('ole_entries'), ['n' => 1]);
$on('a'); store_update('ole_entries', fn($d) => ['n' => 2]);
$on('b'); $age('b', 'ole_entries', 10);
ok('not shared: B still has its copy (5 min)', store_read('ole_entries'), ['n' => 1]);

// 2) shared: B sees A's save once its 3 s are over — one revision query, then the full store
$GLOBALS['EMS_APPDB_SHARED'] = true;
$age('b', 'ole_entries', 10);
ok('shared: B reads A\'s save', store_read('ole_entries'), ['n' => 2]);
ok('…and B\'s JSON copy follows', json_decode(file_get_contents("$base/b/ole_entries.json"), true), ['n' => 2]);
ok('…its mark holds the revision (2 saves)', trim(file_get_contents("$base/b/ole_entries.indb")), '2');
$on('b'); store_update('ole_entries', fn($d) => ['n' => $d['n'] + 10]);   // B saves on top of A's save (one database: nothing lost)
$on('a'); $age('a', 'ole_entries', 10);
ok('A sees B\'s save', store_read('ole_entries'), ['n' => 12]);
// nothing changed: the revision matches → A's JSON copy (no full read); proven by a hand change to A's copy
file_put_contents("$base/a/ole_entries.json", json_encode(['n' => 99])); $age('a', 'ole_entries', 10);
ok('same revision: the JSON copy is used', store_read('ole_entries'), ['n' => 99]);
// within 3 s nothing is asked
$on('b'); store_update('ole_entries', fn($d) => ['n' => 13]);
$on('a'); @touch("$base/a/ole_entries.indb");
ok('within 3 s: the copy', store_read('ole_entries'), ['n' => 99]);
$age('a', 'ole_entries', 4);
ok('after 3 s: the new save', store_read('ole_entries'), ['n' => 13]);

// 3) config/appdb.php
file_put_contents("$base/cfg.php", "<?php return ['server' => '192.168.2.162,1433', 'database' => 'EMS_LinePulse_App', 'user' => 'lp', 'password' => 'x', 'shared' => true];");
$GLOBALS['EMS_APPDB_CFG'] = "$base/cfg.php"; unset($GLOBALS['EMS_APPDB_SHARED']);
ok('config: server, database, shared', [appdb_cfg()['server'], appdb_cfg()['database'], appdb_cfg()['user'], appdb_shared()], ['192.168.2.162,1433', 'EMS_LinePulse_App', 'lp', true]);
file_put_contents("$base/bad.php", "<?php return ['server' => 'x;Database=master', 'database' => 'a b'];");
$GLOBALS['EMS_APPDB_CFG'] = "$base/bad.php";
ok('a bad server / database name is not used', [appdb_cfg()['server'], appdb_cfg()['database'], appdb_shared()], ['localhost', 'EMS_LinePulse_App', false]);

echo $fail ? "\n$fail FAILED\n" : "\nall passed\n";
exit($fail ? 1 : 0);
