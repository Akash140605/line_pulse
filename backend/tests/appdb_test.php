<?php
/**
 * lib/appdb.php + lib/store.php (19-11-2026): the settings in a database (SQL Server at the plant; SQLite here), the JSON
 * file kept beside it, the first copy from JSON, history, and saves made while the database was down.
 * Run:  php tests/appdb_test.php
 */
declare(strict_types=1);
$dir = sys_get_temp_dir() . '/appdb_test_' . getmypid();
@mkdir($dir, 0777, true);
$GLOBALS['EMS_STORE_DIR'] = $dir;
$GLOBALS['EMS_APPDB_DSN'] = 'sqlite:' . $dir . '/app.db';
$GLOBALS['EMS_APPDB_DOWN_FILE'] = $dir . '/down.json';
$GLOBALS['EMS_APPDB_READY_FILE'] = $dir . '/ready.txt';
require_once __DIR__ . '/../lib/store.php';
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
$db = new PDO($GLOBALS['EMS_APPDB_DSN']);
$row = fn($n) => $db->query("SELECT Doc, Rev FROM AppStore WHERE Name = " . $db->quote($n))->fetch(PDO::FETCH_NUM) ?: null;
$hist = fn($n) => (int)$db->query("SELECT COUNT(*) FROM AppStoreHistory WHERE Name = " . $db->quote($n))->fetchColumn();

// 1) first start: an existing JSON file is copied into the database
file_put_contents("$dir/model_master.json", json_encode(['rows' => [['model' => 'A', 'cycle' => 20]]]));
ok('read: the JSON file of before', store_read('model_master'), ['rows' => [['model' => 'A', 'cycle' => 20]]]);
ok('…and it is now in the database (rev 1)', [json_decode($row('model_master')[0], true), (int)$row('model_master')[1]], [['rows' => [['model' => 'A', 'cycle' => 20]]], 1]);

// 2) a save goes to the database, the old version to the history, and the JSON copy follows
store_update('model_master', function ($d) { $d['rows'][] = ['model' => 'B', 'cycle' => 30]; return $d; });
ok('save: database has 2 models, rev 2', [count(json_decode($row('model_master')[0], true)['rows']), (int)$row('model_master')[1]], [2, 2]);
ok('save: the earlier version is in the history', $hist('model_master'), 1);
ok('save: the JSON copy is the same', json_decode(file_get_contents("$dir/model_master.json"), true), json_decode($row('model_master')[0], true));

// 3) the database is the source: a JSON file changed by hand does not win over it (checked once a minute)
file_put_contents("$dir/model_master.json", json_encode(['rows' => []]));
touch("$dir/model_master.indb", time() - STORE_RECHECK_SECONDS - 20);
ok('read comes from the database (and repairs the copy)', [count(store_read('model_master')['rows']), count(json_decode(file_get_contents("$dir/model_master.json"), true)['rows'])], [2, 2]);
// a change made in SSMS shows after the minute
$db->exec("UPDATE AppStore SET Doc = '{\"rows\":[]}' WHERE Name = 'model_master'");
ok('within the 5 minutes: the JSON copy (fast, no database)', count(store_read('model_master')['rows']), 2);
touch("$dir/model_master.indb", time() - STORE_RECHECK_SECONDS - 20);
ok('after the 5 minutes: the database change', count(store_read('model_master')['rows']), 0);
store_update('model_master', fn($d) => ['rows' => [['model' => 'A'], ['model' => 'B']]]);

// 4) a new store with no file: default, then a save creates the row
ok('new store: default', store_read('ole_rca', ['x' => 0]), ['x' => 0]);
store_update('ole_rca', fn($d) => ['x' => 1], ['x' => 0]);
ok('new store saved', json_decode($row('ole_rca')[0], true), ['x' => 1]);

// 5) a refused change (validation) saves nothing
try { store_update('ole_rca', function ($d) { throw new InvalidArgumentException('no'); }); } catch (InvalidArgumentException $e) { }
ok('refused change: nothing saved', [json_decode($row('ole_rca')[0], true), (int)$row('ole_rca')[1]], [['x' => 1], 1]);

// 6) history keeps only the last APPDB_KEEP versions
for ($i = 0; $i < APPDB_KEEP + 5; $i++) store_update('ole_days', fn($d) => ['n' => ($d['n'] ?? 0) + 1]);
ok('history trimmed to ' . APPDB_KEEP, $hist('ole_days'), APPDB_KEEP);
ok('…latest value', store_read('ole_days'), ['n' => APPDB_KEEP + 5]);

// 7) SQL Server down: the save goes to JSON + .pending, and is copied in when it answers again
$GLOBALS['EMS_APPDB_DSN'] = 'sqlite:/nonexistent_dir_xyz/app.db';     // cannot open → down
@unlink($GLOBALS['EMS_APPDB_DOWN_FILE']);
// a fresh PHP run would make a new connection; here the test runs the fallback part on its own
(function () use ($dir) {
    $cur = store_file_read('ole_rca', []);
    store_file_write('ole_rca', ['x' => 99]);
    touch(store_pending_file('ole_rca'));
})();
$GLOBALS['EMS_APPDB_DSN'] = 'sqlite:' . $dir . '/app.db';
ok('pending save: read copies the JSON into the database', store_read('ole_rca'), ['x' => 99]);
ok('…database has it, pending mark gone', [json_decode($row('ole_rca')[0], true), is_file("$dir/ole_rca.pending")], [['x' => 99], false]);

// 8) admin info: no password, the stores listed
$info = appdb_info();
ok('info: names of the stores', array_column($info['stores'], 'Name'), ['model_master', 'ole_days', 'ole_rca']);

// 9) 05-12-2026: the database/tables check is remembered (once in 6 h), for this database only
ok('ready: marked after the first connection', [is_file("$dir/ready.txt"), appdb_is_ready()], [true, true]);
ok('ready: older than 6 h → checked again', appdb_is_ready(time() + APPDB_READY_SECONDS + 5), false);
file_put_contents("$dir/ready.txt", 'another-database');
ok('ready: made for another database → checked again', appdb_is_ready(), false);
file_put_contents("$dir/ready.txt", appdb_ready_key());
ok('query timeout is short', APPDB_QUERY_TIMEOUT <= 15, true);

// 10) 05-12-2026: a store being refreshed by another request → its JSON copy at once, no waiting behind the database
store_update('ole_kpi', fn($d) => ['v' => 1]);
$db->exec("UPDATE AppStore SET Doc = '{\"v\":2}' WHERE Name = 'ole_kpi'");
touch("$dir/ole_kpi.indb", time() - STORE_RECHECK_SECONDS - 20);                // due for the database check
$other = fopen("$dir/ole_kpi.lock", 'c'); flock($other, LOCK_EX);   // another request holds the store
$t0 = microtime(true);
ok('busy store: the JSON copy, without waiting', [store_read('ole_kpi'), microtime(true) - $t0 < 1], [['v' => 1], true]);
ok('busy store: nothing marked as checked', time() - filemtime("$dir/ole_kpi.indb") >= STORE_RECHECK_SECONDS, true);
flock($other, LOCK_UN); fclose($other);
ok('free again: the database value', store_read('ole_kpi'), ['v' => 2]);
$l = store_lock_try('ole_kpi');
ok('store_lock_try: free lock is taken', is_resource($l), true);
store_unlock($l);
// a store with no JSON copy yet never takes the shortcut (its default would be wrong)
ok('no JSON copy: not the shortcut', store_read('kpi_new_store', ['d' => 0]), ['d' => 0]);

// 11) 06-12-2026: SQL Server hanging (PHP's time limit kills the request inside the call, no catch runs)
ok('recheck is every 5 minutes', STORE_RECHECK_SECONDS, 300);
appdb_mark_down('connecting (no answer yet)');
$d = json_decode(file_get_contents($GLOBALS['EMS_APPDB_DOWN_FILE']), true);
ok('mark: down for a minute from now', [abs($d['until'] - (time() + APPDB_DOWN_SECONDS)) <= 1, $d['error']], [true, 'connecting (no answer yet)']);
appdb_mark_down('Login failed; pwd=secret123;x');
ok('mark: no password kept', strpos(file_get_contents($GLOBALS['EMS_APPDB_DOWN_FILE']), 'secret123'), false);
ok('missing database → made again', [appdb_error_means_missing("SQLSTATE[42000]: Cannot open database \"EMS_LinePulse_App\""), appdb_error_means_missing('Invalid object name \'dbo.AppStore\'')], [true, true]);
ok('slow server → database not checked again', [appdb_error_means_missing('Shared Memory Provider: Timeout error [258]'), appdb_error_means_missing('Query timeout expired')], [false, false]);
// a fresh PHP run: a request killed inside the connection leaves the mark → the next request does not try for a minute
$php = PHP_BINARY; $lib = escapeshellarg(__DIR__ . '/../lib/store.php');
$env = "\$GLOBALS['EMS_STORE_DIR']=" . var_export($dir, true) . "; \$GLOBALS['EMS_APPDB_DOWN_FILE']=" . var_export("$dir/down2.json", true) . "; \$GLOBALS['EMS_APPDB_READY_FILE']=" . var_export("$dir/ready.txt", true) . ";";
// (1) killed inside the connection: another process holds the database locked, so the connection hangs, and the
//     request is killed (like PHP's time limit) — no catch runs; the mark written BEFORE connecting must stay
@unlink("$dir/down2.json"); @unlink("$dir/ready.txt");
$lk = new PDO('sqlite:' . "$dir/hang.db"); $lk->exec('BEGIN EXCLUSIVE');
$hang = "$env \$GLOBALS['EMS_APPDB_DSN']='sqlite:' . " . var_export("$dir/hang.db", true) . "; require $lib; appdb(); echo 'returned';";
$t0 = microtime(true);
$o1 = (string)shell_exec('timeout 2 ' . escapeshellarg($php) . ' -r ' . escapeshellarg($hang));
$d2 = @json_decode((string)@file_get_contents("$dir/down2.json"), true);
ok('killed inside the connection: the mark stays (JSON for a minute)', [$o1, microtime(true) - $t0 < 5, ($d2['until'] ?? 0) > time(), $d2['error'] ?? ''], ['', true, true, 'connecting (no answer yet)']);
$lk->exec('ROLLBACK'); $lk = null;
// (2) the next request sees it and does not connect
$next = "$env \$GLOBALS['EMS_APPDB_DSN']='sqlite:' . " . var_export("$dir/app.db", true) . "; require $lib; echo appdb() === null ? 'json' : 'db';";
ok('next request: JSON copies, no connection', shell_exec(escapeshellarg($php) . ' -r ' . escapeshellarg($next)), 'json');
// (3) when it answers again the mark is cleared
@unlink("$dir/down2.json");
$ok3 = "$env \$GLOBALS['EMS_APPDB_DSN']='sqlite:' . " . var_export("$dir/app.db", true) . "; require $lib; echo (appdb() !== null ? 'db' : 'json') . (is_file(\$GLOBALS['EMS_APPDB_DOWN_FILE']) ? '+mark' : '');";
ok('answering: connected, mark cleared', shell_exec(escapeshellarg($php) . ' -r ' . escapeshellarg($ok3)), 'db');
// (4) a connection that fails with an error: marked down with the reason, ready kept (slow ≠ missing)
file_put_contents("$dir/ready.txt", 'x');
$bad = "$env \$GLOBALS['EMS_APPDB_DSN']='nodriver:x'; require $lib; echo appdb() === null ? 'json' : 'db';";
$o4 = shell_exec(escapeshellarg($php) . ' -r ' . escapeshellarg($bad));
$d4 = @json_decode((string)@file_get_contents("$dir/down2.json"), true);
ok('failed connection: JSON, reason kept, ready kept', [$o4, stripos($d4['error'] ?? '', 'driver') !== false, is_file("$dir/ready.txt")], ['json', true, true]);

array_map('unlink', glob("$dir/*") ?: []); @rmdir($dir);
echo $fail ? "appdb_test: $fail FAILED\n" : "appdb_test: ALL OK\n";
exit($fail ? 1 : 0);
