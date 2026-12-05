<?php
/** Scan checks (05-12-2026): read-only SELECTs, the kind of a refused scan, the answer shaped for the screen. */
declare(strict_types=1);
require_once __DIR__ . '/../lib/scanid.php';
require_once __DIR__ . '/../lib/readonly.php';
require_once __DIR__ . '/../lib/scanchecks.php';

$fail = 0;
function ok(string $name, $got, $want): void
{
    global $fail;
    if ($got === $want) { echo "ok   $name\n"; return; }
    $fail++; echo "FAIL $name\n     got:  " . json_encode($got) . "\n     want: " . json_encode($want) . "\n";
}

[$scanSql, $scanP] = sc_scans_sql(['idLo' => 10, 'idHi' => 99]);
foreach (['false' => sc_false_sql(), 'recent' => sc_recent_sql(300), 'scans' => $scanSql, 'models' => sc_models_sql([3, 3, 7])] as $k => $sql)
    ok("$k: reads only (no data-changing SQL)", (bool)preg_match(RO_WRITE_SQL, $sql), false);
ok('refused scans of the period, by day, model and message', [str_contains(sc_false_sql(), 'Tab_FalseScan'), str_contains(sc_false_sql(), ':s'), str_contains(sc_false_sql(), 'GROUP BY')], [true, true, true]);
ok('the last refused scans: at most 1000, newest first', [str_contains(sc_recent_sql(5000), 'TOP 1000'), str_contains(sc_recent_sql(5), 'ORDER BY f.FSId DESC')], [true, true]);
ok('good scans: id range for a fast seek', [$scanP, str_contains($scanSql, "<> 'FALSE'")], [[':idLo' => 10, ':idHi' => 99], true]);
ok('model names: ids once, numbers only', sc_models_sql([3, '3', '7; DROP']), 'SELECT m.MMId AS mm, m.Model AS model FROM dbo.Tab_ModelMaster m WHERE m.MMId IN (3,7)');
ok('no ids: no model query', sc_models_sql([]), '');

// the messages the 4 line scanners give (seen in the line databases, 05-12-2026)
$msgs = ['Component and Model do not match.' => 'part', 'Component Code not found in Product barcode.' => 'part', 'Product and Carton Barcode does not matched.' => 'carton',
    'Product barcode is already scanned.' => 'dup', 'This Panel Code is duplicate, Please contact with Admin to replace it.' => 'dup', 'Wrong Length Carton Barcode Scanned.' => 'length',
    'Wrong Length Product Barcode Scanned.' => 'length', 'This Panel Code is not tested in HVIR system. Please send them into the rework for testing at HVIR.' => 'hvir', 'Something new' => 'other'];
ok('every scanner message gets its kind', array_map('sc_cat', array_keys($msgs)), array_values($msgs));

$s = sc_shape(2, [
    ['d' => '2026-11-03', 'mm' => 5, 'msg' => 'Component and Model do not match.', 'n' => 7, 'u' => 6],
    ['d' => '2026-11-03', 'mm' => 6, 'msg' => 'Product barcode is already scanned.', 'n' => 3, 'u' => 2],
    ['d' => '2026-11-02', 'mm' => 5, 'msg' => 'Product and Carton Barcode does not matched.', 'n' => 2, 'u' => 2],
], ['n' => 1000, 'serials' => 998, 'linked' => 1000], [5 => 'WTT70DLIM5'], [['id' => 9, 't' => '2026-11-03 10:00:00', 'mm' => 6, 'code' => 'X1', 'msg' => 'Product barcode is already scanned.']]);
ok('totals by kind', [$s['refused'], $s['cats']['part'], $s['cats']['dup'], $s['cats']['carton']], [12, 7, 3, 2]);
ok('by model, the most first; a model id without a name shown as its id', [$s['models'][0]['model'], $s['models'][0]['n'], $s['models'][1]['model']], ['WTT70DLIM5', 9, 'Model 6']);
ok('by day, oldest first', array_column($s['days'], 'd'), ['2026-11-02', '2026-11-03']);
ok('good scans and serials', $s['scans'], ['n' => 1000, 'serials' => 998, 'linked' => 1000]);
ok('the last refused scans with their kind', [$s['recent'][0]['cat'], $s['recent'][0]['model'], $s['recent'][0]['code']], ['dup', 'Model 6', 'X1']);

echo $fail ? "$fail FAILED\n" : "scanchecks_test: ALL OK\n";
exit($fail ? 1 : 0);
