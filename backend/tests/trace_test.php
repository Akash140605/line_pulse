<?php
// php tests/trace_test.php — unit traceability (lib/trace.php, 08-12-2026): a machine from its four sub-assembly QRs to the
// MRP label, every interlock and refusal, rework with a part swap, andon escalation and the KPI numbers. No server, no plant DB.
declare(strict_types=1);
$dir = sys_get_temp_dir() . '/trace_test_' . getmypid();
@mkdir($dir, 0775, true);
$GLOBALS['EMS_STORE_DIR'] = $dir;
$GLOBALS['EMS_APPDB_OFF'] = true;
$GLOBALS['EMS_TRACE_DB'] = ':memory:';
$GLOBALS['EMS_CLOCK_FILE'] = $dir . '/clock.json';
require_once __DIR__ . '/../lib/trace.php';
$fail = 0;
function ok(string $t, bool $c, $x = null) { global $fail; echo ($c ? 'ok   ' : 'FAIL ') . $t . ($c ? '' : ' → ' . json_encode($x, JSON_UNESCAPED_UNICODE)) . "\n"; if (!$c) $fail++; }
function bad(callable $f): string { try { $f(); return ''; } catch (InvalidArgumentException $e) { return $e->getMessage(); } }
$T = date('Y-m-d');
store_update('ole_plan', fn() => ['plans' => [$T => ['date' => $T, 'rows' => [
    ['line' => 2, 'customer' => 'Midea', 'segment' => 'T2B1', 'code' => '1MD0040285GXKG01', 'model' => 'MWMSA085GDX(KG) BK HGL', 'plan' => 525],
    ['line' => 2, 'customer' => 'Croma', 'segment' => 'T7B7', 'code' => '1CR00407CRL12001', 'model' => 'CRLW012SMF202301', 'plan' => 200]]]]], ['plans' => []]);
$M = 'MWMSA085GDX(KG) BK HGL';

// layout
$L = tr_layout_stations(2);
ok('layout of Line 2: 104 stations (CP 11, CT 12, Base 10, Tub 8, main 62, rework 1)', count($L) === 104, count($L));
ok('layout: 29 MES stations', count(array_filter($L, fn($s) => $s['mes'] !== 'NONE')) === 29, count(array_filter($L, fn($s) => $s['mes'] !== 'NONE')));
ok('station codes are unique', count(array_unique(array_column($L, 'code'))) === 104);
ok('a scan station without its part is refused', str_contains(bad(fn() => tr_station_clean(['line' => 2, 'zone' => 'CP', 'mp' => 'MP2', 'mes' => 'SCAN'])), 'needs the part'));
ok('setup read without a save = the layout of Line 2', count(tr_setup()['stations']) === 104);
store_update('trace_setup', fn() => ['stations' => $L, 'parts' => [
    ['model' => $M, 'part' => 'SPIN_TIMER', 'pattern' => 'ST85'], ['model' => $M, 'part' => 'WASH_TIMER', 'pattern' => 'WT85'],
    ['model' => $M, 'part' => 'SPIN_MOTOR', 'pattern' => '/^SM\d{6}$/'], ['model' => $M, 'part' => 'WASH_MOTOR', 'pattern' => 'WM'],
    ['model' => $M, 'part' => 'CAPACITOR', 'pattern' => 'CAP'], ['model' => $M, 'part' => 'GEAR_BOX', 'pattern' => 'GB']],
    'labels' => [['model' => $M, 'mrp' => 15990, 'bee' => '5', 'capacity' => '8.5 kg']], 'rules' => ['ngRepeat' => 2]], []);
$do = fn(array $x) => tr_action($x + ['line' => 2], 'Ravi');

// sub-assemblies
ok('generate without a model is refused', bad(fn() => $do(['station' => 'CP-MP1', 'action' => 'generate'])) === 'Choose the model first.');
$cp = $do(['station' => 'CP-MP1', 'action' => 'generate', 'model' => $M]);
ok('CP QR generated: CP2-yymmdd-0001, plan qty, label to print', $cp['ok'] && preg_match('/^CP2-\d{6}-0001$/', $cp['serial']) && $cp['plan'] === 525 && $cp['print']['type'] === 'CP_QR' && str_starts_with($cp['msg'], 'CP barcode '), $cp);
$r = $do(['station' => 'CP-MP2', 'action' => 'scan', 'codes' => [$cp['serial'], 'XX123']]);
ok('wrong spin timer for the model: refused', !$r['ok'] && $r['why'] === 'WRONG_PART', $r);
$r = $do(['station' => 'CP-MP2', 'action' => 'scan', 'codes' => [$cp['serial'], 'ST85-0001']]);
ok('right spin timer: accepted and checked', $r['ok'] && $r['checked'], $r);
$cp2 = $do(['station' => 'CP-MP1', 'action' => 'generate', 'model' => $M])['serial'];
$r = $do(['station' => 'CP-MP2', 'action' => 'scan', 'codes' => [$cp2, 'ST85-0001']]);
ok('the same part QR on a second unit: DUPLICATE', !$r['ok'] && $r['why'] === 'DUPLICATE', $r);
$r = $do(['station' => 'CP-MP6', 'action' => 'scan', 'codes' => [$cp['serial']]]);
ok('CP MP6 before the wash timer: missing part', !$r['ok'] && $r['why'] === 'MISSING_PART' && str_contains($r['msg'], 'WASH_TIMER'), $r);
$do(['station' => 'CP-MP3', 'action' => 'scan', 'codes' => [$cp['serial'], 'WT85-0001']]);
ok('CP MP6 after both timers: OK', $do(['station' => 'CP-MP6', 'action' => 'scan', 'codes' => [$cp['serial']]])['ok']);
$r = $do(['station' => 'CP-MP10', 'action' => 'test', 'codes' => [$cp['serial']], 'result' => 'OK']);
ok('CP QC OK, OK sticker to print', $r['ok'] && $r['result'] === 'OK' && $r['print']['type'] === 'OK', $r);

$ct = $do(['station' => 'CT-MP1', 'action' => 'generate', 'model' => $M])['serial'];
$do(['station' => 'CT-MP11', 'action' => 'test', 'codes' => [$ct], 'result' => 'OK']);
$base = $do(['station' => 'BASE-MP6', 'action' => 'generate', 'model' => $M, 'codes' => ['CAP-777']]);
ok('Base QR with its capacitor', $base['ok'] && $base['part']['part'] === 'CAPACITOR', $base);
$base = $base['serial'];
$do(['station' => 'BASE-MP7', 'action' => 'scan', 'codes' => [$base, 'SM123456']]);
$r = $do(['station' => 'BASE-MP15', 'action' => 'test', 'codes' => [$base], 'result' => 'OK']);
ok('Base QC before the wash motor scan: refused', !$r['ok'] && $r['why'] === 'MISSING_PART', $r);
$do(['station' => 'BASE-MP10', 'action' => 'scan', 'codes' => [$base, 'WM-9']]);
ok('Base QC OK', $do(['station' => 'BASE-MP15', 'action' => 'test', 'codes' => [$base], 'result' => 'OK'])['ok']);
$tub = $do(['station' => 'TUB-MP5', 'action' => 'generate', 'model' => $M])['serial'];
$r = $do(['station' => 'MAIN-MP2', 'action' => 'marry', 'codes' => [$tub, $base]]);
ok('Tub without its gear box scan cannot be married', !$r['ok'] && $r['why'] === 'MISSING_PART', $r);
$do(['station' => 'TUB-MP10', 'action' => 'scan', 'codes' => [$tub, 'GB-1']]);
$croma = $do(['station' => 'BASE-MP6', 'action' => 'generate', 'model' => 'CRLW012SMF202301'])['serial'];
$r = $do(['station' => 'MAIN-MP2', 'action' => 'marry', 'codes' => [$tub, $croma]]);
ok('a Base of another model (or not QC OK): refused', !$r['ok'] && in_array($r['why'], ['QC_NOT_OK', 'MISSING_PART', 'MODEL_MISMATCH'], true), $r);

// machine
$r = $do(['station' => 'MAIN-MP2', 'action' => 'marry', 'codes' => [$base, $tub]]);
ok('Tub + Base married (any order): machine M2-… born', $r['ok'] && preg_match('/^M2-\d{6}-0001$/', $r['serial']), $r);
$m = $r['serial'];
$r = $do(['station' => 'MAIN-MP2', 'action' => 'marry', 'codes' => [$tub, $base]]);
ok('marrying the same Tub again: refused', !$r['ok'] && $r['why'] === 'MARRIED', $r);
$r = $do(['station' => 'MAIN-MP14', 'action' => 'marry', 'codes' => [$tub, $cp['serial']]]);
ok('CP before the CT: refused', !$r['ok'] && $r['why'] === 'INTERLOCK', $r);
ok('CT married with the Tub QR', $do(['station' => 'MAIN-MP11', 'action' => 'marry', 'codes' => [$tub, $ct]])['ok']);
$r = $do(['station' => 'MAIN-MP27', 'action' => 'test', 'codes' => [$cp['serial']], 'result' => 'OK']);
ok('HVIR 1 with a CP that is not married yet: refused', !$r['ok'] && $r['why'] === 'NOT_MARRIED', $r);
ok('CP married with the CT QR', $do(['station' => 'MAIN-MP14', 'action' => 'marry', 'codes' => [$ct, $cp['serial']]])['ok']);
$r = $do(['station' => 'MAIN-MP30', 'action' => 'test', 'codes' => [$cp['serial']], 'result' => 'OK']);
ok('LQC before HVIR 1: interlock', !$r['ok'] && $r['why'] === 'INTERLOCK', $r);
$r = $do(['station' => 'MAIN-MP27', 'action' => 'test', 'codes' => [$cp['serial']], 'result' => 'OK', 'values' => ['HV kV' => 1.5, 'IR MΩ' => 120]]);
ok('HVIR 1 OK with the CP QR, values saved', $r['ok'] && $r['serial'] === $m, $r);
$do(['station' => 'MAIN-MP30', 'action' => 'test', 'codes' => [$cp['serial']], 'result' => 'OK']);
$do(['station' => 'MAIN-MP32', 'action' => 'test', 'codes' => [$cp['serial']], 'result' => 'OK']);
ok('an NG without the defect: refused', bad(fn() => $do(['station' => 'MAIN-MP33', 'action' => 'test', 'codes' => [$cp['serial']], 'result' => 'NG'])) === 'Write or choose the defect.');
$r = $do(['station' => 'MAIN-MP33', 'action' => 'test', 'codes' => [$cp['serial']], 'result' => 'NG', 'defect' => ['name' => 'Spin not working', 'dept' => 'Production Assy', 'type' => 'Process']]);
ok('FT NG: written with its defect, machine to rework', $r['ok'] && $r['result'] === 'NG' && $r['ng'] > 0, $r);
$r = $do(['station' => 'MAIN-AUTO1', 'action' => 'route', 'codes' => [$cp['serial']]]);
ok('transfer unit sends it to the rework line', $r['route'] === 'REWORK' && str_contains($r['msg'], 'Spin not working'), $r);
$r = $do(['station' => 'MAIN-MP50', 'action' => 'label', 'codes' => [$cp['serial']]]);
ok('no label for a machine with an open NG', !$r['ok'] && in_array($r['why'], ['INTERLOCK', 'OPEN_NG'], true), $r);
$r = $do(['station' => 'RW-MP37', 'action' => 'rework', 'codes' => [$cp['serial']]]);
ok('rework: the open NG listed with the children', $r['ok'] && count($r['open']) === 1 && $r['children']['CP'] === $cp['serial'], $r);
// swap the CP
$cpN = $do(['station' => 'CP-MP1', 'action' => 'generate', 'model' => $M])['serial'];
$do(['station' => 'CP-MP2', 'action' => 'scan', 'codes' => [$cpN, 'ST85-0009']]); $do(['station' => 'CP-MP3', 'action' => 'scan', 'codes' => [$cpN, 'WT85-0009']]); $do(['station' => 'CP-MP6', 'action' => 'scan', 'codes' => [$cpN]]);
$do(['station' => 'CP-MP10', 'action' => 'test', 'codes' => [$cpN], 'result' => 'OK']);
ok('rework close needs the action text', bad(fn() => $do(['station' => 'RW-MP37', 'action' => 'rework', 'step' => 'close', 'codes' => [$m]])) === 'Write what was done.');
$r = $do(['station' => 'RW-MP37', 'action' => 'rework', 'step' => 'close', 'codes' => [$m], 'remark' => 'Spin timer changed with CP', 'result' => 'OK', 'swap' => ['kind' => 'CP', 'new' => $cpN]]);
ok('rework closed with a CP swap', $r['ok'], $r);
$s = tr_search($cpN);
ok('search by the new CP: the machine, its new CP, the swap in the history', $s['machine']['serial'] === $m && $s['machine']['cp'] === $cpN && in_array('SWAP', array_column($s['events'], 'kind'), true), $s['machine'] ?? null);
ok('the old CP is free and marked NG', tr_search($cp['serial'])['unit']['parent'] === null && tr_search($cp['serial'])['unit']['status'] === 'NG');
$r = $do(['station' => 'MAIN-MP50', 'action' => 'label', 'codes' => [$cpN]]);
ok('after rework: the label still needs the FT re-test', !$r['ok'] && $r['why'] === 'INTERLOCK' && str_contains($r['msg'], 'MP33'), $r);
$do(['station' => 'MAIN-MP34', 'action' => 'test', 'codes' => [$cpN], 'result' => 'OK']);
$do(['station' => 'MAIN-MP48', 'action' => 'test', 'codes' => [$cpN], 'result' => 'OK']);
$do(['station' => 'MAIN-MP49', 'action' => 'test', 'codes' => [$cpN], 'result' => 'OK']);
$r = $do(['station' => 'MAIN-MP50', 'action' => 'label', 'codes' => [$cpN]]);
ok('label: FG serial, BEE + silver label, XML', $r['ok'] && $r['fg'] && count($r['print']) === 2 && str_contains($r['xml'], "<cp>$cpN</cp>"), $r);
$fg = $r['fg'];
ok('a second label of the same machine keeps the FG serial', $do(['station' => 'MAIN-MP50', 'action' => 'label', 'codes' => [$cpN]])['fg'] === $fg);
$r = $do(['station' => 'MAIN-MP57', 'action' => 'pack', 'codes' => ['BEE' . $fg, $cp2]]);
ok('pack: BEE label and serial of different units refused', !$r['ok'] && in_array($r['why'], ['MISMATCH', 'UNKNOWN'], true), $r);
$r = $do(['station' => 'MAIN-MP57', 'action' => 'pack', 'codes' => ['BEE' . $fg, $fg], 'carton' => 'C-1']);
ok('pack: MRP label ₹15,990.00, machine FG', $r['ok'] && str_contains($r['print']['lines'][1], '15,990.00') && tr_search($fg)['machine']['status'] === 'FG', $r);

// andon & escalation
$r = $do(['station' => 'MAIN-MP33', 'action' => 'andon', 'step' => 'open', 'type' => 'Maintenance', 'note' => 'FT jig']);
ok('andon call opened', $r['ok']);
$a = tr_db();
$an = tr_andons($a, tr_setup(), [2]);
ok('open call listed with level 1 (supervisor at once), next level in 10 min', count($an) >= 1 && $an[0]['esc']['level'] === 1 && $an[0]['esc']['next']['inMin'] === 10, $an[0]['esc'] ?? null);
$e = tr_escalation(tr_setup()['esc'], ['type' => 'Maintenance', 'line' => 2, 'opened_at' => date('Y-m-d H:i:s', time() - 35 * 60)], time());
ok('after 35 min: level 3 (plant head)', $e['level'] === 3 && $e['next'] === null, $e);
$m2 = $do(['station' => 'MAIN-MP2', 'action' => 'marry', 'codes' => ['X', 'Y']]);
ok('unknown QR at marriage: refused, not an error', !$m2['ok']);
// two NG at one station within an hour → automatic Quality call
foreach ([1, 2] as $i) { $c = $do(['station' => 'CT-MP1', 'action' => 'generate', 'model' => $M])['serial']; $do(['station' => 'CT-MP11', 'action' => 'test', 'codes' => [$c], 'result' => 'NG', 'defect' => ['name' => 'Lid damper loose']]); }
ok('2 NG at CT-MP11 within an hour → automatic Quality call', (bool)array_filter(tr_andons($a, tr_setup(), [2]), fn($x) => $x['station'] === 'CT-MP11' && $x['type'] === 'Quality' && $x['auto']));
$id = array_values(array_filter(tr_andons($a, tr_setup(), [2]), fn($x) => $x['type'] === 'Maintenance'))[0]['id'];
$do(['station' => 'MAIN-MP33', 'action' => 'andon', 'step' => 'ack', 'id' => $id]);
$do(['station' => 'MAIN-MP33', 'action' => 'andon', 'step' => 'close', 'id' => $id]);
ok('call taken and closed', !array_filter(tr_andons($a, tr_setup(), [2]), fn($x) => $x['id'] === $id));

// live + KPI
$lv = tr_live(2);
$mp33 = array_values(array_filter($lv['stations'], fn($s) => $s['code'] === 'MAIN-MP33'))[0];
ok('live: only MES stations, MP33 with 1 NG today, 1 machine FG', count($lv['stations']) === 29 && $mp33['today']['ng'] === 1 && $lv['fg'] === 1, [$mp33['today'], $lv['fg']]);
$k = tr_kpi([2], $T, $T);
ok('KPI trace: 1 of 1 FG units with all 4 sub-assemblies = 100 %', $k['trace']['value'] === 100.0, $k['trace']);
ok('KPI child part: accepted ÷ (accepted + wrong / duplicate)', $k['childpart']['n'] === $k['childpart']['ok'] + 2 && $k['childpart']['value'] < 100, $k['childpart']);
ok('KPI function test first pass: 0 of 1 (first FT was NG)', $k['functest'] === ['value' => 0.0, 'ok' => 0, 'n' => 1], $k['functest']);
ok('KPI HVIR first pass 2 of 2, LQC 1 of 1', $k['hvir']['value'] === 100.0 && $k['hvir']['n'] === 2 && $k['leak']['value'] === 100.0, [$k['hvir'], $k['leak']]);
ok('KPI with no scans in the period: null', tr_kpi([2], '2020-01-01', '2020-01-02')['trace']['value'] === null);
ok('escalation rule: a level 5 is refused', bad(fn() => tr_esc_clean(['type' => 'Quality', 'level' => 5, 'name' => 'x'])) === 'Level must be 1 … 4');
ok('part rule: a bad regex is refused', str_contains(bad(fn() => tr_part_rule_clean(['model' => 'x', 'part' => 'CAPACITOR', 'pattern' => '/[/'])), 'not a valid regex'));

// 08-12-2026: the supervisor's sub-assembly plan
ok('assembly plan merged per model', count(tr_plan_merged(2)) === 2);
ok('no CT plan: the CT station works to the Assembly plan', tr_gen_plan(2, 'CT')['src'] === 'assembly');
ok('sub-plan: a model twice is refused', str_contains(bad(fn() => tr_subplan_clean([['model' => 'A', 'plan' => 5], ['model' => 'a', 'plan' => 6]])), 'twice'));
ok('sub-plan: a plan over 9999 is refused', str_contains(bad(fn() => tr_subplan_clean([['model' => 'A', 'plan' => 10000]])), '0 … 9999'));
ok('sub-plan: an unknown kind is refused', str_contains(bad(fn() => tr_subplan_save(2, $T, ['XX' => []], 'sup')), 'Unknown'));
$sp = tr_subplan_save(2, $T, ['CT' => [['model' => 'CT-ONLY-MODEL', 'code' => 'CTX', 'plan' => 2]]], 'Supervisor');
ok('sub-plan saved for CT with who / when', ($sp['kinds']['CT'][0]['plan'] ?? 0) === 2 && $sp['by'] === 'Supervisor' && $sp['at'] !== '', $sp);
ok('CT station now works to its own plan', tr_gen_plan(2, 'CT')['src'] === 'sub' && tr_gen_plan(2, 'CT')['rows'][0]['model'] === 'CT-ONLY-MODEL');
ok('CP plan untouched (still the Assembly plan)', tr_gen_plan(2, 'CP')['src'] === 'assembly');
store_update('trace_setup', fn($d) => ['rules' => ['strictPlan' => true, 'stopAtPlan' => true, 'ngRepeat' => 2]] + $d, []);
$r = $do(['station' => 'CT-MP1', 'action' => 'generate', 'model' => $M]);
ok('strict plan: a model not in the CT plan is refused', !$r['ok'] && $r['why'] === 'NOT_IN_PLAN' && str_contains($r['msg'], 'CT sub-assembly plan'), $r);
$r1 = $do(['station' => 'CT-MP1', 'action' => 'generate', 'model' => 'CT-ONLY-MODEL']); $r2 = $do(['station' => 'CT-MP1', 'action' => 'generate', 'model' => 'CT-ONLY-MODEL']);
ok('CT units made to its plan (2 of 2)', $r1['ok'] && $r2['ok'] && $r2['plan'] === 2 && $r2['made'] === 2, [$r1, $r2]);
$r = $do(['station' => 'CT-MP1', 'action' => 'generate', 'model' => 'CT-ONLY-MODEL']);
ok('stop at plan: the third is refused PLAN_DONE', !$r['ok'] && $r['why'] === 'PLAN_DONE', $r);
tr_subplan_save(2, $T, ['CT' => []], 'Supervisor');
ok('an empty list removes the CT plan', tr_gen_plan(2, 'CT')['src'] === 'assembly');

array_map('unlink', glob("$dir/*") ?: []); @rmdir($dir);
echo $fail ? "\n$fail FAILED\n" : "\nall passed\n";
exit($fail ? 1 : 0);
