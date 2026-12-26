<?php
// php tests/deptflow_test.php — departments of a login, transfers, what a department sees (26-12-2026), without a server
declare(strict_types=1);
require_once __DIR__ . '/../lib/deptflow.php';
$fail = 0;
function ok(string $t, bool $c, $x = null) { global $fail; echo ($c ? 'ok   ' : 'FAIL ') . $t . ($c ? '' : ' → ' . json_encode($x)) . "\n"; if (!$c) $fail++; }
$A = ['users' => ['sup' => ['depts' => ['d4', 'd5', 'd4', 'x y']]]];
ok('departments of a login, cleaned', df_depts($A, 'sup') === ['d4', 'd5'] && df_depts($A, 'other') === [] && df_depts($A, '') === []);
$P = ['1' => ['name' => 'A', 'bd' => 'd4', 'act' => true], '2' => ['name' => 'B', 'bd' => 'd5', 'act' => true, 'moves' => [['from' => 'd4', 'to' => 'd5', 'date' => '2026-12-10']]], '3' => ['name' => 'C', 'bd' => 'd1', 'act' => true], '4' => ['name' => 'L', 'bd' => 'd4', 'act' => false]];
ok('department on a day follows the transfer', df_dept_on($P['2'], '2026-12-09') === 'd4' && df_dept_on($P['2'], '2026-12-10') === 'd5' && df_dept_on($P['1'], '2026-12-01') === 'd4');
$dates = ['2026-12-09', '2026-12-10']; $c = fn($s) => ['G', '', '', '', $s, 1];
$rows = [['1', 'A', '', '', '', '', '', '', '', [$c('P-P'), $c('A-A')]], ['2', 'B', '', '', '', '', '', '', '', [$c('P-P'), $c('P-P')]], ['3', 'C', '', '', '', '', '', '', '', [$c('P-P'), $c('P-P')]]];
$r = df_people($P, $rows, $dates, ['d4'], '2026-12-26'); $b = array_column($r, null, 'c');
ok('only its people; a moved person only on the days he was there; one who left without a day is out', array_keys($b) == [1, 2] && $b['2']['x'][0] !== null && $b['2']['x'][1] === null && $b['2']['d'] === ['d4', ''], $r);
[$Q, $d] = df_move($P, ['1', '2', '4', '9'], 'd4', 'd7', '2026-12-26', 'short', 'x', 'n');
ok('moved: only who is still in the sending department and working', $d === ['1'] && $Q['1']['bd'] === 'd7' && $Q['1']['moves'][0]['from'] === 'd4' && $Q['2'] === $P['2'] && $Q['4'] === $P['4'], $d);
$w = ['from' => 'd4', 'to' => 'd7', 'status' => 'wait'];
ok('the receiving side accepts, the sending side cancels, others nothing', df_may($w, 'accept', ['d7']) && !df_may($w, 'accept', ['d4']) && df_may($w, 'cancel', ['d4']) && !df_may($w, 'cancel', ['d7']) && !df_may($w, 'reject', ['d1']) && df_may($w, 'accept', null) && !df_may(['status' => 'done'] + $w, 'accept', null));
ok('requests seen: from or to its departments', count(df_reqs([$w + ['at' => '1'], ['from' => 'd1', 'to' => 'd2', 'at' => '2']], ['d7'])) === 1);
echo $fail ? "$fail FAILED\n" : "all passed\n"; exit($fail ? 1 : 0);
