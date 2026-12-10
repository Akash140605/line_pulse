<?php
/** admin/appdb_move.php (10-12-2026): this PC's settings database → the shared one; dry run writes nothing; .pending wins. */
declare(strict_types=1);
$base = sys_get_temp_dir() . '/appdb_move_' . getmypid();
@mkdir("$base/data", 0777, true);
$GLOBALS['EMS_STORE_DIR'] = "$base/data";
$GLOBALS['EMS_APPDB_DSN'] = "sqlite:$base/shared.db";
$GLOBALS['EMS_MOVE_SRC_DSN'] = "sqlite:$base/local.db";
$GLOBALS['EMS_APPDB_DOWN_FILE'] = "$base/down.json";
$GLOBALS['EMS_APPDB_READY_FILE'] = "$base/ready.txt";
$GLOBALS['EMS_APPDB_CFG'] = "$base/none.php";
require_once __DIR__ . '/../admin/appdb_move.php';
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
$src = new PDO($GLOBALS['EMS_MOVE_SRC_DSN']); appdb_tables($src);
$src->exec("INSERT INTO AppStore VALUES ('model_master', '{\"rows\":[1,2]}', 7, '2026-12-10 10:00:00'), ('ole_entries', '{\"e\":1}', 3, '2026-12-10 10:00:00'), ('ui_settings', '{\"u\":1}', 2, '2026-12-10 10:00:00')");
file_put_contents("$base/data/ole_entries.json", json_encode(['e' => 2])); touch("$base/data/ole_entries.pending");
// the shared database already has an old copy of one store (the other server opened a page first)
$sh = new PDO($GLOBALS['EMS_APPDB_DSN']); appdb_tables($sh);
$sh->exec("INSERT INTO AppStore VALUES ('model_master', '{\"rows\":[]}', 1, '2026-12-01 10:00:00')");
$get = fn($n) => ($r = $sh->query("SELECT Doc, Rev FROM AppStore WHERE Name = " . $sh->quote($n))->fetch(PDO::FETCH_NUM)) ? [json_decode($r[0], true), (int)$r[1]] : null;

[$okDry, $rep] = appdb_move(false);
ok('dry run: ok, 3 stores listed', [$okDry, count(array_filter($rep, fn($l) => str_starts_with($l, '  ')))], [true, 3]);
ok('dry run: nothing written', [$get('ole_entries'), $get('model_master')], [null, [['rows' => []], 1]]);
ok('dry run: no document in the report', str_contains(implode("\n", $rep), '"rows"'), false);

[$okGo, $rep2] = appdb_move(true);
ok('go: ok', $okGo, true);
ok('go: model master replaces the old copy (rev 2, old one in history)', [$get('model_master'), (int)$sh->query("SELECT COUNT(*) FROM AppStoreHistory WHERE Name='model_master'")->fetchColumn()], [[['rows' => [1, 2]], 2], 1]);
ok('go: a .pending store comes from its newer JSON file', $get('ole_entries'), [['e' => 2], 1]);
ok('go: .pending cleared, mark = revision', [is_file("$base/data/ole_entries.pending"), trim((string)@file_get_contents("$base/data/ole_entries.indb"))], [false, '1']);
ok('go: the third store too', $get('ui_settings'), [['u' => 1], 1]);

// this PC's database cannot be opened: the JSON copies of the stores it had (.indb marks)
$GLOBALS['EMS_MOVE_SRC_DSN'] = "sqlite:/nonexistent_dir_x/none.db";
file_put_contents("$base/data/line_settings.json", json_encode(['l' => 4])); file_put_contents("$base/data/line_settings.indb", '3');
[$okJ, $repJ] = appdb_move(true);
ok('no local database: JSON copies used and said so', [$okJ, str_contains($repJ[0], 'using the JSON copies'), $get('line_settings')], [true, true, [['l' => 4], 1]]);

// no other server named and no test source: refused
unset($GLOBALS['EMS_MOVE_SRC_DSN']);
ok('no config/appdb.php: refused', appdb_move(true)[0], false);
echo $fail ? "\n$fail FAILED\n" : "\nall passed\n";
exit($fail ? 1 : 0);
