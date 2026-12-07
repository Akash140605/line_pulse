<?php
/** lib/barcodemodel.php (07-12-2026): the model of a scanned barcode.  Run: php tests/barcodemodel_test.php */
declare(strict_types=1);
require __DIR__ . '/../lib/barcodemodel.php';
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
$M = [
  ['mmId' => 589, 'model' => '70DLIM 5', 'code' => '1200751', 'vStart' => 0, 'vEnd' => 0, 'company' => 'VOLTAS'],
  ['mmId' => 621, 'model' => 'WTT80DBLGBLSSWH5GLDE', 'code' => '1200760', 'vStart' => 1, 'vEnd' => 7, 'company' => 'VOLTAS'],
  ['mmId' => 590, 'model' => 'WT70C3000RR', 'code' => '1N57', 'vStart' => 5, 'vEnd' => 8, 'company' => 'SAMSUNG'],
  ['mmId' => 700, 'model' => 'SHORT', 'code' => '12', 'vStart' => 0, 'vEnd' => 0, 'company' => 'X'],
  ['mmId' => 701, 'model' => 'DX A', 'code' => '8899', 'vStart' => 0, 'vEnd' => 0, 'company' => 'DIXON'],
  ['mmId' => 702, 'model' => 'DX B', 'code' => '8899', 'vStart' => 0, 'vEnd' => 0, 'company' => 'DIXON'],
  ['mmId' => 703, 'model' => '70DLIM 5', 'code' => '1200751', 'vStart' => 0, 'vEnd' => 0, 'company' => 'VOLTAS'],
];
ok('serial starting with the model code', bm_match('1200751A26L003334', $M)['best'], ['mmId' => 589, 'model' => '70DLIM 5', 'code' => '1200751', 'company' => 'VOLTAS']);
ok('lower case is the same', bm_match('1200760a26k000001', $M)['best']['model'] ?? null, 'WTT80DBLGBLSSWH5GLDE');
ok('code in the middle at VStart..VEnd (1-based)', bm_match('R0911N57Z0042', $M)['best']['model'] ?? null, 'WT70C3000RR');
ok('code at VStart..VEnd (0-based kept by some masters)', bm_match('R09A11N57Z', $M)['best']['model'] ?? null, 'WT70C3000RR');
ok('code of 2 characters is never trusted', bm_match('12XYZ999', $M)['best'], null);
ok('two different models with the same code → both, the user picks', array_column(bm_match('8899000123', $M)['several'], 'model'), ['DX A', 'DX B']);
ok('the same model twice in the master is one answer', bm_match('1200751XYZ', $M)['best']['model'] ?? null, '70DLIM 5');
ok('nothing matches', bm_match('ZZZZ123456', $M), ['best' => null, 'several' => []]);
ok('barcode check: a serial', bm_code_ok('1200751A26L003334'), true);
ok('barcode check: with - / . _', bm_code_ok('AB-12/34.5_6'), true);
ok('barcode check: too short / spaces / quotes refused', [bm_code_ok('12'), bm_code_ok('12 34 56'), bm_code_ok("12'; DROP"), bm_code_ok(str_repeat('9', 61))], [false, false, false, false]);
echo $fail ? "barcodemodel_test: $fail FAILED\n" : "barcodemodel_test: ALL OK\n";
exit($fail ? 1 : 0);
