<?php
// php backend/tests/mmaster_test.php — Model master revisions (lib/mmaster.php)
declare(strict_types=1);
require_once __DIR__ . '/../lib/mmaster.php';
$fail = 0;
function ok(string $n, bool $c, $x = null) { global $fail; echo ($c ? 'ok   ' : 'FAIL ') . $n . ($c || $x === null ? '' : ' → ' . json_encode($x)) . "\n"; if (!$c) $fail++; }
$store = ['rows' => [
  ['id' => 'a', 'company' => 'AARZOO', 'model' => 'WSTLP65BD', 'cycle' => 20.57, 'lines' => [1], 'code' => '', 'segment' => ''],
  ['id' => 'b', 'company' => 'ABAJ', 'model' => 'ABAJ (AS65)', 'cycle' => 22, 'lines' => [2], 'code' => '1AB00400AS650001'],
  ['id' => 'c', 'company' => 'X', 'model' => 'KEEP1', 'cycle' => 18, 'lines' => []],
  ['id' => 'd', 'company' => 'Y', 'model' => 'SAME', 'cycle' => 24, 'lines' => []],
]];
$items = [
  ['company' => 'AARZOO', 'model' => 'WSTLP65BD', 'code' => '1AZ00404LP65BD01', 'cycle' => 20, 'segment' => 'T4B4', 'capacity' => '6.5', 'type' => 'Plastic'],
  ['company' => 'abaj', 'model' => 'whatever', 'code' => '1AB00400AS650001', 'cycle' => 0],
  ['company' => 'NEW', 'model' => 'NEW1', 'code' => 'N1', 'cycle' => 21],
  ['company' => 'NEW', 'model' => 'NEW0', 'code' => 'N0', 'cycle' => 0],
  ['company' => 'Y', 'model' => 'SAME', 'cycle' => 24],
];
$x = mm_revise($store, $items, '2026-12-09', 'admin', 'rev test', 'file.xlsx', '2026-12-09 15:30:00');
$R = array_column($x['rows'], null, 'model'); $c = $x['rev']['counts'];
ok('revision 1, counts', $x['rev']['rev'] === 1 && $c['cycle'] === 1 && $c['inactive'] === 1 && $c['new'] === 2 && $c['same'] === 1 && $c['notInFile'] === 1, $c);
ok('cycle 20.57 → 20 from 09-12: the days before keep 20.57', mm_cycle_on($R['WSTLP65BD'], '2026-12-08') === 20.57 && mm_cycle_on($R['WSTLP65BD'], '2026-12-09') === 20.0 && $R['WSTLP65BD']['prevCycle'] === 20.57);
ok('details filled (segment, code)', $R['WSTLP65BD']['segment'] === 'T4B4' && $R['WSTLP65BD']['code'] === '1AZ00404LP65BD01');
ok('matched by material code, cycle 0 → inactive from 09-12, before still 22', $R['ABAJ (AS65)']['active'] === false && mm_cycle_on($R['ABAJ (AS65)'], '2026-12-08') === 22.0 && mm_cycle_on($R['ABAJ (AS65)'], '2026-12-09') === null);
ok('a new model has no cycle before its revision day', mm_cycle_on($R['NEW1'], '2026-12-08') === null && mm_cycle_on($R['NEW1'], '2026-12-10') === 21.0);
ok('a new model with 0 is added inactive', $R['NEW0']['active'] === false && mm_cycle_on($R['NEW0'], '2026-12-10') === null);
ok('a row not in the file is untouched', $R['KEEP1']['cycle'] === 18 && !isset($R['KEEP1']['hist']));
$ch = array_column($x['rev']['changes'], null, 'model');
ok('variance kept: old 20.57, new 20, −0.57 s, −2.8 %', $ch['WSTLP65BD']['old'] === 20.57 && $ch['WSTLP65BD']['diff'] === -0.57 && $ch['WSTLP65BD']['pct'] === -2.8, $ch['WSTLP65BD']);
$s2 = mm_with_rev($store, $x['rows'], $x['rev'], '2026-12-09 15:30:00');
$y = mm_revise($s2, [['company' => 'AARZOO', 'model' => 'WSTLP65BD', 'cycle' => 19], ['company' => 'abaj', 'model' => 'z', 'code' => '1AB00400AS650001', 'cycle' => 23]], '2026-12-15', 'admin', '', '', '2026-12-15 09:00:00');
$R2 = array_column($y['rows'], null, 'model');
ok('revision 2 on 15-12: three cycles in the history', $y['rev']['rev'] === 2 && mm_cycle_on($R2['WSTLP65BD'], '2026-12-01') === 20.57 && mm_cycle_on($R2['WSTLP65BD'], '2026-12-10') === 20.0 && mm_cycle_on($R2['WSTLP65BD'], '2026-12-15') === 19.0);
ok('an inactive model given a cycle again is active from that day', $R2['ABAJ (AS65)']['active'] === true && mm_cycle_on($R2['ABAJ (AS65)'], '2026-12-16') === 23.0 && $y['rev']['counts']['reactivated'] === 1);
ok('the days it was inactive stay without a cycle (09–14 Dec)', mm_cycle_on($R2['ABAJ (AS65)'], '2026-12-12') === null && mm_cycle_on($R2['ABAJ (AS65)'], '2026-12-08') === 22.0);
ok('revisions newest first', array_column(mm_with_rev($s2, $y['rows'], $y['rev'], 'x')['revs'], 'rev') === [2, 1]);
// 09-12-2026 (later): a revision for every day, and moving R1 to every day
$z = mm_revise($store, [['company' => 'AARZOO', 'model' => 'WSTLP65BD', 'cycle' => 20], ['company' => 'ABAJ', 'model' => 'x', 'code' => '1AB00400AS650001', 'cycle' => 0]], mm_from_of('all', '2026-12-09'), 'admin', '', '', 'now');
$Z = array_column($z['rows'], null, 'model');
ok('from "all": the past has the new cycle, an inactive model has no cycle on any day', mm_cycle_on($Z['WSTLP65BD'], '2026-01-01') === 20.0 && mm_cycle_on($Z['ABAJ (AS65)'], '2026-01-01') === null && $z['rev']['from'] === '');
ok('from: today / all / a date', mm_from_of(null, '2026-12-09') === '2026-12-09' && mm_from_of('all', 'x') === '' && mm_from_of('2026-12-01', 'x') === '2026-12-01');
$m = mm_refrom($s2, 1, '', 'now', 'admin');
$M = array_column($m['rows'], null, 'model');
ok('R1 moved to every day: 20 also on 01-12, inactive on 01-12, new model on 01-12', mm_cycle_on($M['WSTLP65BD'], '2026-12-01') === 20.0 && mm_cycle_on($M['ABAJ (AS65)'], '2026-12-01') === null && mm_cycle_on($M['NEW1'], '2026-12-01') === 21.0 && $m['revs'][0]['from'] === '' && $m['n'] === 4 && $M['NEW0']['inactiveFrom'] === '', $M['WSTLP65BD']['hist'] ?? null);
$m2 = mm_refrom($s2, 1, '2026-12-05', 'now', 'admin'); $M2 = array_column($m2['rows'], null, 'model');
ok('R1 moved to 05-12: old cycle on 04-12, new on 05-12', mm_cycle_on($M2['WSTLP65BD'], '2026-12-04') === 20.57 && mm_cycle_on($M2['WSTLP65BD'], '2026-12-05') === 20.0 && mm_cycle_on($M2['ABAJ (AS65)'], '2026-12-05') === null && mm_cycle_on($M2['ABAJ (AS65)'], '2026-12-04') === 22.0);
echo $fail ? "FAILED $fail\n" : "ALL OK\n";
exit($fail ? 1 : 0);
