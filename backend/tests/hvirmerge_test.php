<?php
/** api/hvir.php hvir_merge (12-12-2026): the tester's history + our copy in one answer, nothing counted twice. */
declare(strict_types=1);
$src = file_get_contents(__DIR__ . '/../api/hvir.php');
$a = strpos($src, 'function hvir_merge('); $b = strpos($src, "\ntry {\n    \$out = null;", $a);
eval(substr($src, $a, $b - $a));
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
$sum = fn($t, $p, $f, $line, $day) => ['total' => $t, 'pass' => $p, 'fail' => $f, 'panels' => $t, 'byTest' => ['GT' => $f, 'IR' => 0, 'HV' => 0, 'RT' => 0, 'LC' => 0],
    'byLine' => $line, 'byCustomer' => [], 'byModel' => [], 'byDay' => $day, 'byHour' => []];
$h = ['cols' => ['TRId', 'PanelCode', 'TestDateTime'], 'rows' => [[1, 'OLD1', '2024-12-21 14:10:00.000'], [2, 'OLD2', '2026-12-09 10:00:00.000']],
    'summary' => $sum(2, 1, 1, [['k' => '2', 'n' => 2, 'fail' => 1]], [['k' => '2024-12-21', 'n' => 1, 'fail' => 1], ['k' => '2026-12-09', 'n' => 1, 'fail' => 0]]),
    'lastByLine' => [['k' => '2', 'last' => '2026-12-09 10:00:00', 'first' => '2024-12-21 14:10:00', 'n' => 2]]];
$c = ['ok' => true, 'cols' => ['CapId', 'CapAt', 'PanelCode', 'TestDateTime', 'TRId'], 'rows' => [[7, '2026-12-11 17:33:09', 'NEW', '2026-12-11 17:30:02.000', 9]],
    'summary' => $sum(1, 1, 0, [['k' => '1', 'n' => 1, 'fail' => 0]], [['k' => '2026-12-11', 'n' => 1, 'fail' => 0]]),
    'lastByLine' => [['k' => '1', 'last' => '2026-12-11 17:30:02', 'first' => '2026-12-10 14:21:06', 'n' => 1]], 'source' => 'capture'];
$m = hvir_merge($h, $c, 2);
ok('columns: tester first, then ours', $m['cols'], ['TRId', 'PanelCode', 'TestDateTime', 'CapId', 'CapAt']);
ok('rows newest first, limit kept', $m['rows'], [[9, 'NEW', '2026-12-11 17:30:02.000', 7, '2026-12-11 17:33:09'], [2, 'OLD2', '2026-12-09 10:00:00.000', null, null]]);
ok('totals added', [$m['summary']['total'], $m['summary']['pass'], $m['summary']['fail'], $m['summary']['byTest']['GT']], [3, 2, 1, 1]);
ok('by line', $m['summary']['byLine'], [['k' => '1', 'n' => 1, 'fail' => 0], ['k' => '2', 'n' => 2, 'fail' => 1]]);
ok('by day', array_column($m['summary']['byDay'], 'k'), ['2024-12-21', '2026-12-09', '2026-12-11']);
ok('last test of each line', array_map(fn($x) => [$x['k'], $x['last']], $m['lastByLine']), [['1', '2026-12-11 17:30:02'], ['2', '2026-12-09 10:00:00']]);
ok('the rest of our answer kept', $m['source'], 'capture');
echo $fail ? "FAILED $fail\n" : "all ok\n";
