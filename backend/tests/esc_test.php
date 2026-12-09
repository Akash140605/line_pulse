<?php
// php backend/tests/esc_test.php — escalation matrix cleaning and state (lib/esc.php)
declare(strict_types=1);
require_once __DIR__ . '/../lib/esc.php';
$fail = 0;
function ok(string $n, bool $c) { global $fail; echo ($c ? 'ok   ' : 'FAIL ') . $n . "\n"; if (!$c) $fail++; }
$d = esc_clean([]);
ok('default: 2 types, 7 levels for every line', count($d['types']) === 2 && count($d['matrices']['0']['levels']) === 7);
ok('default L4 has three boxes, B1 60 / B2 240', count($d['matrices']['0']['levels'][3]['boxes']) === 3 && $d['matrices']['0']['levels'][3]['times'] === ['B1' => 60, 'B2' => 240]);
$c = esc_clean(['types' => [['code' => 'b 1', 'label' => '<b>Stop</b>', 'color' => 'red'], ['code' => 'B1'], ['code' => 'B3', 'label' => 'Safety', 'color' => '#123abc']],
    'matrices' => ['2' => ['levels' => [['boxes' => [['role' => 'Tech', 'phone' => '98x10', 'email' => 'bad']], 'times' => ['B1' => '15', 'B3' => -4]], ['boxes' => []]]], 'x' => ['levels' => []], '99' => []]]);
ok('types cleaned, repeat dropped, colour checked', array_column($c['types'], 'code') === ['B1', 'B3'] && $c['types'][0]['label'] === 'Stop' && $c['types'][0]['color'] === '#B71C1C' && $c['types'][1]['color'] === '#123ABC');
ok('line 2 kept with one level, an empty level dropped, bad line keys dropped, every-line matrix added', array_keys($c['matrices']) === [0, 2] && count($c['matrices']['2']['levels']) === 1);
$l = $c['matrices']['2']['levels'][0];
ok('times clamped / per type, phone and email cleaned', $l['times'] === ['B1' => 15, 'B3' => 0] && $l['boxes'][0]['phone'] === '9810' && $l['boxes'][0]['email'] === '');
$lv = $d['matrices']['0']['levels'];
$s = esc_state($lv, 'B1', 45);
ok('B1 open 45 min: levels 1–3 told, next L4 in 15 min', $s['level'] === 3 && $s['told'] === [1, 2, 3] && $s['next'] === ['level' => 4, 'at' => 60, 'inMin' => 15]);
$s = esc_state($lv, 'B2', 500);
ok('B2 open 500 min: up to L4, next L5 at 1440', $s['level'] === 4 && $s['next']['level'] === 5);
$s = esc_state($lv, 'B1', 600);
ok('B1 at 8 h: L6 and L7 both told', $s['level'] === 7 && $s['next'] === null);
ok('a line without its own matrix uses the every-line one', esc_matrix_for($c, 3) === $c['matrices']['0'] && esc_matrix_for($c, 2) === $c['matrices']['2']);
ok('answer keeps line numbers as object keys', json_encode(esc_out(esc_clean([])))[0] === '{' && strpos(json_encode(esc_out(esc_clean([]))), '"matrices":{"0":') !== false);
echo $fail ? "FAILED $fail\n" : "ALL OK\n";
exit($fail ? 1 : 0);
