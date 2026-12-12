<?php
/** lib/hvircap.php (11-12-2026): every HVIR test copied before the tester writes the next one over it. */
declare(strict_types=1);
$base = sys_get_temp_dir() . '/hvircap_' . getmypid(); @mkdir($base, 0777, true);
$GLOBALS['EMS_STORE_DIR'] = $base;
require_once __DIR__ . '/../lib/hvircap.php';
// 12-12-2026: Line 1's model master (model code 1200973 at the start of its barcodes) — instead of the line database
$GLOBALS['EMS_HVIR_LINEMODELS'] = [1 => [['mmId' => 7, 'model' => 'WTT14UEA/BKSSDG5GTDA', 'code' => '1200973', 'vStart' => 0, 'vEnd' => 0, 'company' => 'Voltas'], ['mmId' => 8, 'model' => 'WTTUEA/BKSSDGTDA', 'code' => '1200973', 'vStart' => 0, 'vEnd' => 0, 'company' => 'Voltas']], 2 => [], 3 => [], 4 => []];   // two models share the code: the name in the barcode decides
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
$src = new PDO("sqlite:$base/tester.db", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$app = new PDO("sqlite:$base/app.db", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$src->exec('CREATE TABLE tbl (TRId INTEGER, PanelCode TEXT, AssyLine INTEGER, FinalResult TEXT, TestDateTime TEXT, HVLeakageCurrent TEXT, HVResult TEXT)');
$src->exec("INSERT INTO tbl VALUES (1, '1200984', 2, 'Pass', '2026-12-11 09:51:49.000', '1.150 mA', 'Pass'), (2, '1200759', 1, 'Pass', '2026-12-11 09:46:19.000', '1.1 mA', 'Pass')");
$S = [$src, 'tbl'];
$n = fn() => (int)$app->query('SELECT COUNT(*) FROM HvirCapture')->fetchColumn();

$r = hvcap_run($app, $S);
ok('first look: the 2 tests the tester has', [$r['new'], $r['updated'], $n()], [2, 0, 2]);
$r = hvcap_run($app, $S);
ok('nothing changed: nothing added', [$r['new'], $r['updated'], $n()], [0, 0, 2]);
// the tester writes the next test of 1200984 over the same row (new time, new values)
$src->exec("UPDATE tbl SET TestDateTime = '2026-12-11 09:53:10.000', HVLeakageCurrent = '3.95 mA', HVResult = 'Fail', FinalResult = 'Fail' WHERE TRId = 1");
$r = hvcap_run($app, $S);
ok('rewritten row: a new test', [$r['new'], $n()], [1, 3]);
// and again, only the time changes
$src->exec("UPDATE tbl SET TestDateTime = '2026-12-11 09:54:40.000' WHERE TRId = 1");
$r = hvcap_run($app, $S);
ok('only the time changed: a new test', [$r['new'], $n()], [1, 4]);
// the same test completed later (same code, line and time, a value filled in): updated, not doubled
$src->exec("UPDATE tbl SET HVLeakageCurrent = '1.2 mA', HVResult = 'Pass', FinalResult = 'Pass' WHERE TRId = 1");
$r = hvcap_run($app, $S);
ok('same test completed: updated, not added', [$r['new'], $r['updated'], $n()], [0, 1, 4]);
$rows = $app->query("SELECT PanelCode, TestDateTime, FinalResult, HVLeakageCurrent FROM HvirCapture WHERE PanelCode = '1200984' ORDER BY TestDateTime")->fetchAll(PDO::FETCH_NUM);
ok('the 3 tests of 1200984 kept', $rows, [['1200984', '2026-12-11 09:51:49.000', 'Pass', '1.150 mA'], ['1200984', '2026-12-11 09:53:10.000', 'Fail', '3.95 mA'], ['1200984', '2026-12-11 09:54:40.000', 'Pass', '1.2 mA']]);
// 12-12-2026: every test in our copy has its serial (model, assy line, day, test-time order) and its full code
$sr = $app->query("SELECT PanelCode, AssyLine, TestDateTime, SerialNo, FullCode FROM HvirCapture ORDER BY TestDateTime")->fetchAll(PDO::FETCH_NUM);
ok('serials stored', array_map(fn($r) => [$r[0], (int)$r[3], $r[4]], $sr), [
    ['1200759', 1, '1200759-1-111226-0001'], ['1200984', 1, '1200984-2-111226-0001'], ['1200984', 2, '1200984-2-111226-0002'], ['1200984', 3, '1200984-2-111226-0003']]);
// a column the tester adds later
$src->exec('ALTER TABLE tbl ADD COLUMN Operator TEXT');
$src->exec("UPDATE tbl SET TestDateTime = '2026-12-11 09:56:00.000', Operator = 'A1' WHERE TRId = 1");
$r = hvcap_run($app, $S);
ok('new tester column copied too', [$r['new'], $app->query("SELECT Operator FROM HvirCapture WHERE TestDateTime = '2026-12-11 09:56:00.000'")->fetchColumn()], [1, 'A1']);
// 12-12-2026: the full copy of the history — only the missing tests, many rows per insert; run again: nothing doubled
$ins = $src->prepare('INSERT INTO tbl (TRId, PanelCode, AssyLine, FinalResult, TestDateTime, HVLeakageCurrent, HVResult) VALUES (?, ?, ?, ?, ?, ?, ?)');
for ($i = 0; $i < 450; $i++) $ins->execute([100 + $i, 'OLD' . $i, 1 + $i % 4, $i % 9 ? 'Pass' : 'Fail', sprintf('2024-12-%02d 14:%02d:00.000', 1 + $i % 28, $i % 60), '1.0 mA', 'Pass']);
$before = $n();
$r = hvcap_run($app, $S, true);
ok('full copy: the 450 old tests added, the current ones not doubled', [$r['new'], $n() - $before], [450, 450]);
$r = hvcap_run($app, $S, true);
ok('full copy again: nothing added', [$r['new'], $n() - $before], [0, 450]);
$src->exec('DELETE FROM tbl WHERE TRId >= 100');
// 12-12-2026: the fast look (every 2 s, by TRId) — two tests written over the same row a few seconds apart: both kept
$src->exec("UPDATE tbl SET TestDateTime = '" . date('Y-m-d') . " 10:00:01.000', FinalResult = 'Pass' WHERE TRId = 1");
hvcap_run($app, $S);                       // the full look: row 1 is "hot" (written in the last 3 days)
$b2 = $n();
$src->exec("UPDATE tbl SET TestDateTime = '" . date('Y-m-d') . " 10:00:21.000', FinalResult = 'Fail' WHERE TRId = 1");
$r1 = hvcap_run($app, $S, false, true);
$src->exec("UPDATE tbl SET TestDateTime = '" . date('Y-m-d') . " 10:00:42.000', FinalResult = 'Pass' WHERE TRId = 1");
$r2 = hvcap_run($app, $S, false, true);
ok('fast look: each overwrite kept', [$r1['new'], $r2['new'], $n() - $b2], [1, 1, 2]);
$r3 = hvcap_run($app, $S);
ok('full look after fast looks: nothing doubled', $r3['new'], 0);
// 12-12-2026: a tester PC with a wrong clock — a NEW test (TRId above the highest seen) written with an old date gets
// RealTime = when we first saw it; its serial is of that real day
$src->exec("INSERT INTO tbl (TRId, PanelCode, AssyLine, FinalResult, TestDateTime, HVLeakageCurrent, HVResult) VALUES (3, '120097314UEA092600842', 1, 'Pass', '2026-10-06 17:45:14.000', '1 mA', 'Pass')");
$r = hvcap_run($app, $S, false, true);
$rt = $app->query("SELECT RealTime, TestDateTime, FullCode FROM HvirCapture WHERE PanelCode = '120097314UEA092600842'")->fetch(PDO::FETCH_NUM);
ok('wrong clock: real time kept, tester time kept, serial of the real day', [substr((string)$rt[0], 0, 10), $rt[1], (string)$rt[2] !== ''], [date('Y-m-d'), '2026-10-06 17:45:14.000', true]);
// a second barcode of the same model a minute later: the model from the barcode, serial 0002 of that model
$src->exec("INSERT INTO tbl (TRId, PanelCode, AssyLine, FinalResult, TestDateTime, HVLeakageCurrent, HVResult) VALUES (4, '120097314UEA092600856', 1, 'Pass', '2026-10-06 17:46:14.000', '1 mA', 'Pass')");
sleep(1); hvcap_run($app, $S, false, true);
$mm = $app->query("SELECT PanelCode, ModelName, SerialNo, FullCode FROM HvirCapture WHERE PanelCode LIKE '120097314UEA%' ORDER BY COALESCE(RealTime, TestDateTime), CapId")->fetchAll(PDO::FETCH_NUM);
ok('barcode: the model from the line model master, serials of that model', array_map(fn($r) => [$r[1], (int)$r[2]], $mm), [['WTT14UEA/BKSSDG5GTDA', 1], ['WTT14UEA/BKSSDG5GTDA', 2]]);
ok('barcode: the full code is of the model', (string)$mm[1][3], 'WTT14UEA/BKSSDG5GTDA-1-' . date('dmy') . '-0002');
$src->exec("DELETE FROM tbl WHERE TRId IN (3, 4)");
// 12-12-2026: the tester's history table — two tests written over the same row between two looks: both kept
$src->exec('CREATE TABLE tbl_Hist (HistId INTEGER PRIMARY KEY AUTOINCREMENT, HistAt TEXT, Op TEXT, TRId INTEGER, RowXml TEXT)');
$src->exec("UPDATE tbl SET TestDateTime = '2026-12-12 11:00:20.000', FinalResult = 'Pass' WHERE TRId = 1");
$src->exec("INSERT INTO tbl_Hist (HistAt, Op, TRId, RowXml) VALUES ('2026-12-12 11:00:05.000', 'U', 1, '<r TRId=\"1\" PanelCode=\"1200984\" AssyLine=\"2\" FinalResult=\"Fail\" TestDateTime=\"2026-12-12T11:00:05\" HVResult=\"Fail\"/>'),
  ('2026-12-12 11:00:20.000', 'U', 1, '<r TRId=\"1\" PanelCode=\"1200984\" AssyLine=\"2\" FinalResult=\"Pass\" TestDateTime=\"2026-12-12T11:00:20\" HVResult=\"Pass\"/>')");
$before = $n();
$r = hvcap_run($app, $S);
ok('history: the test overwritten between two looks is kept too', [$n() - $before, (int)$app->query("SELECT COUNT(*) FROM HvirCapture WHERE TestDateTime LIKE '2026-12-12 11:00:%'")->fetchColumn()], [2, 2]);
ok('history: the SQL Server time is kept (SavedAt)', $app->query("SELECT SavedAt FROM HvirCapture WHERE TestDateTime = '2026-12-12 11:00:05.000'")->fetchColumn(), '2026-12-12 11:00:05.000');
$r = hvcap_run($app, $S);
ok('history: read once (the position moves on)', $n() - $before, 2);
// the tester's table was never written by the capture
ok('tester rows untouched', (int)$src->query('SELECT COUNT(*) FROM tbl')->fetchColumn(), 2);
ok('time format', hvcap_time('2026-12-11T09:46:19.1234567'), '2026-12-11 09:46:19.123');
// 12-12-2026: a big tester table (history) and a tester PC with a wrong clock — new rows (by TRId) and the model-only rows
// the tester writes over are still seen, whatever date they carry
$src2 = new PDO("sqlite:$base/tester2.db", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$app2 = new PDO("sqlite:$base/app2.db", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$src2->exec('CREATE TABLE tbl (TRId INTEGER, PanelCode TEXT, AssyLine INTEGER, FinalResult TEXT, TestDateTime TEXT)');
$src2->beginTransaction(); $i2 = $src2->prepare('INSERT INTO tbl VALUES (?, ?, 2, ?, ?)');
for ($i = 1; $i <= 20050; $i++) $i2->execute([$i, sprintf('120024470DLIM2112202%05d', $i), 'Pass', '2024-12-21 14:10:00.000']);
$i2->execute([20051, 'MWMSA120GDXKG', 'Pass', '2026-11-01 10:00:00.000']);
$src2->commit();
$GLOBALS['EMS_STORE_DIR'] = "$base/s2"; @mkdir("$base/s2");
$S2 = [$src2, 'tbl'];
$r = hvcap_run($app2, $S2);
ok('big table: only the newest rows by TRId looked at', (int)$app2->query('SELECT COUNT(*) FROM HvirCapture')->fetchColumn() <= 5100, true);
$src2->exec("INSERT INTO tbl VALUES (20052, '120097314UEA092600842', 1, 'Pass', '2026-10-06 17:45:14.000')");
$src2->exec("UPDATE tbl SET TestDateTime = '2026-10-06 17:46:00.000', FinalResult = 'Fail' WHERE TRId = 20051");   // within the newest 5000 TRIds
$r = hvcap_run($app2, $S2);
ok('wrong clock: the new row and the rewritten model row both copied', $r['new'], 2);
ok('both in our copy', (int)$app2->query("SELECT COUNT(*) FROM HvirCapture WHERE PanelCode IN ('120097314UEA092600842', 'MWMSA120GDXKG')")->fetchColumn(), 3);
$GLOBALS['EMS_STORE_DIR'] = $base;
// 12-12-2026: the full copy is off (the page reads the tester's history itself)
ok('full copy off', hvcap_full_pending(), false);
$src2 = $app2 = null; foreach (glob("$base/s2/*") as $f) @unlink($f); @rmdir("$base/s2"); array_map('unlink', glob("$base/*")); @rmdir($base);
echo $fail ? "$fail FAILED\n" : "all ok\n"; exit($fail ? 1 : 0);
