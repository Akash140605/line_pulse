<?php
/** lib/scanrules.php (10-12-2026): the Dixon Scan Station rules, with the real barcodes of its self-test (Line 3 / Line 4). */
declare(strict_types=1);
require_once __DIR__ . '/../lib/scanrules.php';
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
$samsung = fn() => sr_model(['mmId' => 590, 'company' => 'SAMSUNG', 'model' => 'WT70C3000RR', 'code' => '1N57', 'len' => 15, 'clen' => 14, 'np' => 1, 'nc' => 1, 'panel' => true]);
$midea = fn() => sr_model(['mmId' => 569, 'company' => 'MIDEA', 'model' => 'MWMSA075GDXKG', 'code' => 'MWMSA075', 'len' => 22, 'clen' => 22, 'panel' => true]);
$no = fn($p) => false;
$run = function (array $m, array $labels, ?callable $dup = null) use ($no) { $s = sr_session($m); $out = []; foreach ($labels as $l) { $r = sr_scan($m, $s, $l, $dup ?? $no); if ($r['ok']) $s = $r['session']; $out[] = $r; } return [$out, $s]; };

[$r, $s] = $run($samsung(), ["1N57\r\n", '1N5759DLA14787X', '1N5759DLA14787']);
ok('Samsung good piece: model (CR/LF out) → serial → carton', [$r[0]['ok'], $s['component'], $r[1]['ok'], $r[2]['ok'], $r[2]['complete']], [true, '1N57', true, true, true]);
[$r, $s] = $run($samsung(), ['N53', '1N5759DLA03865A', '1N57', '1N5759DLA1478', '1R8159DLA02899T']);
ok('rejections with the line texts', array_map(fn($x) => $x['error'], $r), [SR_ERR_COMPONENT, SR_ERR_COMPONENT, null, SR_ERR_PRODUCT_LENGTH, SR_ERR_COMPONENT_NOT_IN_PRODUCT]);
ok('…a failed scan keeps the step', $s['step'], 2);
[$r] = $run($samsung(), ['1N57', '1N5759DLA14787X'], fn($p) => $p === '1N5759DLA14787X');
ok('serial packed before → duplicate', $r[1]['error'], SR_ERR_DUPLICATE);
[$r, $s] = $run($samsung(), ['1N57', '1N5759DLA14788B', '8806095529776', '1N5759DLA14765', '1n5759dla14788']);
ok('carton: EAN → length, other piece → match, lower case ok', [$r[2]['error'], $r[3]['error'], $r[4]['ok'], $r[4]['complete']], [SR_ERR_CARTON_LENGTH, SR_ERR_CARTON_MATCH, true, true]);
[$r] = $run($midea(), ['WMSA075GDXKG', 'BTK-7001', 'MWMSA075GDXKG', 'MWMSA075GDXKG260901979', 'MWMSA075GDXKG', 'MWMSA075GDXKG261000742', 'MWMSA075GDXKG260901979']);
ok('Midea (Line 4): label longer than the code, carton = serial', array_map(fn($x) => $x['error'] ?? ($x['complete'] ? 'done' : 'ok'), $r),
   [SR_ERR_COMPONENT, SR_ERR_COMPONENT, 'ok', 'ok', SR_ERR_CARTON_LENGTH, SR_ERR_CARTON_MATCH, 'done']);
$np = $midea(); $np['panel'] = false;
ok('company without panel scan starts at the serial and checks the code', [sr_session($np)['step'], sr_scan($np, sr_session($np), 'XXXXXXXXGDXKG260901979', $no)['error']], [2, SR_ERR_MODELCODE_NOT_IN_PRODUCT]);
$pos = $midea(); $pos['vs'] = 1; $pos['ve'] = 8;
ok('model code at a fixed place', [sr_code_in_product($pos, 'MWMSA075GDXKG260901979'), sr_code_in_product($pos, 'XMWMSA075DXKG260901979')], [true, false]);
$b = $samsung(); $b['mBlocked'] = true;
ok('blocked model refused', sr_scan($b, sr_session($b), '1N57', $no)['error'], SR_ERR_BLOCKED);
$two = $midea(); $two['np'] = 2; $two['nc'] = 2;
[$r] = $run($two, ['MWMSA075GDXKG', 'MWMSA075GDXKG260901979', 'MWMSA075GDXKG260901980', 'MWMSA075GDXKG260901979', 'MWMSA075GDXKG260901979', 'MWMSA075GDXKG260901979']);
ok('2 serial + 2 carton labels', array_map(fn($x) => $x['error'] ?? ($x['complete'] ? 'done' : 'ok'), $r), ['ok', 'ok', SR_ERR_PRODUCT_REPEAT, 'ok', 'ok', 'done']);
ok('empty scan: not logged', [sr_scan($samsung(), sr_session($samsung()), '   ', $no)['error'], sr_scan($samsung(), sr_session($samsung()), '   ', $no)['message']], [null, 'Empty scan.']);
// the server's piece check
ok('piece check: good', sr_check_piece($samsung(), '1N57', '1N5759DLA14787X', ['1N5759DLA14787'], $no)[0], true);
ok('piece check: carton of another piece', sr_check_piece($samsung(), '1N57', '1N5759DLA14787X', ['1N5759DLA14765'], $no)[2], SR_ERR_CARTON_MATCH);
ok('piece check: duplicate', sr_check_piece($samsung(), '1N57', '1N5759DLA14787X', ['1N5759DLA14787'], fn($p) => true)[2], SR_ERR_DUPLICATE);
ok('piece check: missing carton', sr_check_piece($two, 'MWMSA075GDXKG', 'MWMSA075GDXKG260901979', ['MWMSA075GDXKG260901979'], $no)[0], false);
// describe / validate
ok('rules text', sr_describe($samsung())[1], '2. Serial number: exactly 15 characters, must contain the scanned model label, and must not be packed before.');
$v = sr_validate(sr_model(['mmId' => 900001, 'companyId' => 5, 'model' => 'WT70C3000RR', 'code' => '1N5759DLA14787X1', 'len' => 15, 'clen' => 14, 'vs' => 2, 've' => 3]), [['mmId' => 590, 'companyId' => 5, 'model' => 'wt70c3000rr', 'code' => '1N57']]);
ok('validate: code too long, position size, same name', count($v['errors']), 3);
$v = sr_validate(sr_model(['mmId' => 900002, 'companyId' => 5, 'model' => 'NEW1', 'code' => '1N57', 'len' => 15, 'clen' => 14]), [['mmId' => 590, 'companyId' => 5, 'model' => 'WT70C3000RR', 'code' => '1N57']]);
ok('validate: same code elsewhere is a warning only', [count($v['errors']), count($v['warnings'])], [0, 1]);
echo $fail ? "\n$fail FAILED\n" : "\nall passed\n";
exit($fail ? 1 : 0);
