<?php
/** lib/scantest.php (10-12-2026): the TEST database of the web Scan Station (SQLite here; the settings database on the server). */
declare(strict_types=1);
$base = sys_get_temp_dir() . '/scantest_' . getmypid();
@mkdir($base, 0777, true);
$GLOBALS['EMS_STORE_DIR'] = $base;
$GLOBALS['EMS_SCANTEST_DB'] = "$base/st.sqlite";
require_once __DIR__ . '/../lib/scantest.php';
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
$a = st_db();
$m = sr_model(['mmId' => 590, 'companyId' => 7, 'company' => 'SAMSUNG', 'model' => 'WT70C3000RR', 'code' => '1N57', 'len' => 15, 'clen' => 14]);
$id = st_save_piece($a, 3, $m, '1N57', '1N5759DLA14787X', ['1N5759DLA14787'], 'Web-1', 'admin');
ok('a piece is saved with an id', $id > 0, true);
ok('duplicate in TEST on that line only', [st_dup_test($a, 3, '1N5759DLA14787X'), st_dup_test($a, 4, '1N5759DLA14787X'), st_dup_test($a, 3, 'X')], [true, false, false]);
st_save_reject($a, 3, $m, '1N5759DLA1478', SR_ERR_PRODUCT_LENGTH, 'Web-1', 'admin');
$day = substr(st_now(), 0, 10);
$t = st_today($a, 3, $day);
ok('today: packed, rejected, by model', [$t['packed'], $t['rejected'], $t['byModel'][0]['n'], $t['byModel'][0]['model']], [1, 1, 1, 'WT70C3000RR']);
ok('today: recent has both, newest first, last piece', [count($t['recent']), $t['last']['serial']], [2, '1N5759DLA14787X']);
$r = st_report_rows($a, 3, $day, $day);
ok('report rows: pieces by day/hour/model, rejects by message', [$r['pieces'][0][2], $r['pieces'][0][4], $r['rejects'][0][2], $r['rejects'][0][3]], [590, 1, SR_ERR_PRODUCT_LENGTH, 1]);
// TEST models / companies on top of the line's
st_master_put($a, 3, 'company', 900001, ['title' => 'TESTCO', 'panel' => false, 'blocked' => false], 'admin');
st_master_put($a, 3, 'model', 900001, ['companyId' => 900001, 'model' => 'NEW-1', 'code' => 'AB12', 'len' => 12, 'clen' => 12], 'admin');
st_master_put($a, 3, 'model', 590, ['companyId' => 7, 'model' => 'WT70C3000RR', 'code' => '1N57', 'len' => 15, 'clen' => 15], 'admin');   // a line model changed in TEST
st_master_put($a, 3, 'model', 590, ['companyId' => 7, 'model' => 'WT70C3000RR', 'code' => '1N57', 'len' => 15, 'clen' => 13], 'admin');   // changed again: one row
[$ms, $cs] = st_merge([$m], [['companyId' => 7, 'title' => 'SAMSUNG', 'panel' => true, 'blocked' => false]], st_master($a, 3));
$by = array_column($ms, null, 'mmId');
ok('merge: TEST model added, with its company settings', [$by[900001]['company'], $by[900001]['panel'], $by[900001]['test']], ['TESTCO', false, true]);
ok('merge: a line model changed in TEST (last change wins)', [$by[590]['clen'], $by[590]['test'], $by[590]['company']], [13, true, 'SAMSUNG']);
ok('merge: companies sorted', array_column($cs, 'title'), ['SAMSUNG', 'TESTCO']);
ok('next id from 900001, above all', [st_next_id([590, 12]), st_next_id([590, 900001])], [900001, 900002]);
ok('nothing of another line', st_master($a, 4), ['model' => [], 'company' => []]);
echo $fail ? "\n$fail FAILED\n" : "\nall passed\n";
exit($fail ? 1 : 0);
