<?php
// php tests/deptguess_test.php — the department of a row without one; the rules are the same as the screen's (deptRules.js)
declare(strict_types=1);
require __DIR__ . '/../lib/deptguess.php';
$fail = 0; $ok = function (string $t, bool $c, $x = null) use (&$fail) { echo ($c ? 'ok   ' : 'FAIL ') . $t . ($c ? '' : ' → ' . json_encode($x)) . "\n"; if (!$c) $fail++; };
preg_match_all("~^  \[/(.*)/i, '([^']+)'\],~m", (string)file_get_contents(__DIR__ . '/../../frontend/src/utils/deptRules.js'), $m, PREG_SET_ORDER);
$ok('same rules as the screen', count($m) > 10 && array_map(fn($x) => ['~' . $x[1] . '~i', $x[2]], $m) === DEPT_RULES, count($m));
$bad = array_filter(DEPT_RULES, fn($r) => @preg_match($r[0], '') === false); $ok('every rule is a valid pattern', !$bad, $bad);
$ok('reasons', [dept_guess('XML fine issue'), dept_guess('Spin tub shortage'), dept_guess('Conveyor breakdown'), dept_guess('x', 'Moulding'), dept_guess('zzz')] === ['IT', 'Moulding Store', 'Maint', 'Moulding QA', 'Prod']);
$ok('none', dept_none('Not set') && dept_none(' ') && !dept_none('IT'));
$src = file_get_contents(__DIR__ . '/../api/ole.php'); $a = strpos($src, 'const OLE_KINDS'); $b = strpos($src, '$body = store_begin();');
function store_read(string $k, $d = []) { return $d; }
eval(substr($src, $a, $b - $a));
$e = ole_clean(['date' => '2026-12-28', 'line' => 1, 'hour' => 10, 'losses' => [['model' => 'A', 'reason' => 'Compressor trip', 'min' => 5, 'dept' => 'Not set'], ['model' => 'A', 'reason' => 'My own words', 'min' => 2], ['model' => 'A', 'reason' => '', 'min' => 1], ['model' => 'A', 'reason' => 'x', 'min' => 1, 'dept' => 'IT']], 'rework' => [['station' => 'Functional', 'model' => 'A', 'reason' => 'abc', 'qty' => 1, 'cat' => 'Moulding']]], ole_reasons());
$ok('saving: never "Not set"', array_column($e['losses'], 'dept') === ['Maint', 'Prod', 'Prod', 'IT'] && $e['rework'][0]['dept'] === 'Moulding QA', $e);
echo $fail ? "FAILED $fail\n" : "all ok\n"; exit($fail ? 1 : 0);
