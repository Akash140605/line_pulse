<?php
// php backend/tests/ccc_test.php — CCC · customer cost comparison (lib/ccc.php): cost of a box, the operations, the variance that is kept
declare(strict_types=1);
require_once __DIR__ . '/../lib/ccc.php';
$fail = 0;
function ok(string $n, bool $c) { global $fail; echo ($c ? 'ok   ' : 'FAIL ') . $n . "\n"; if (!$c) $fail++; }
$eq = fn($a, $b) => abs((float)$a - (float)$b) < 0.001;
$FX = ['USD' => 90.0, 'CNY' => 12.5];
$T = '2027-01-02 10:00:00'; $at = fn(int $s) => date('Y-m-d H:i:s', strtotime($T) + $s);
/** the effects of an option add up to its cost */
$adds = function (array $s) use ($eq): bool { foreach ($s['opts'] as $o) { $d = 0; foreach ($s['log'] as $e) if (($e['o'] ?? '') === $o['o']) $d += $e['d'] ?? 0; if (!$eq($d, ccc_total($o, $s['fx']))) return false; } return true; };

ok('cost: qty × price × rate × (1 + duty)', $eq(ccc_cost(['q' => 2, 'p' => 4.2, 'c' => 'USD', 'x' => 10], $FX), 831.6) && $eq(ccc_cost(['p' => 30, 'c' => 'CNY'], $FX), 375) && $eq(ccc_cost(['q' => 3, 'p' => 5], $FX), 15));
ok('no price = no cost; a price of 0 is a price', ccc_cost(['q' => 2, 'sp' => 'PP'], $FX) === 0.0 && ccc_cell(['p' => 0]) === ['p' => 0.0]);
ok('a box is cleaned', ccc_cell(['sp' => " <b>PP</b>\n natural ", 'q' => '2', 'p' => '-4', 'c' => 'EUR', 'x' => '5', 'z' => 1]) == ['sp' => 'bPP/b natural', 'q' => 2.0, 'x' => 5.0]);

$s = ccc_new(['our' => ['b' => 'LLOYD', 'm' => 'GLWS755', 'mid' => 'm1'], 'comp' => ['b' => 'Midea', 'm' => 'MT80'], 'items' => [['n' => 'Motor', 'o' => ['sp' => 'Al 120 W', 'p' => 400]], ['n' => 'Plastic', 'g' => 'Plastic parts'], ['n' => ''], 'x']], 's0123456789', 'raj', $T, $FX);
ok('new: two options, the items with a name, the name of the comparison', count($s['opts']) === 2 && count($s['items']) === 2 && $s['name'] === 'LLOYD GLWS755 vs Midea MT80' && $s['fxLive'] === true);
ok('what is filled at the start is in the log as filled, not as a variance', $s['log'][0]['k'] === 'item+' && $s['log'][0]['v'] === 'fill' && $eq($s['log'][0]['d'], 400) && $adds($s));
[$m, $pl] = array_column($s['items'], 'i');

$s = ccc_apply($s, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'p', 'v' => '4.2'], ['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'c', 'v' => 'USD']], 'raj', $at(10));
ok('a first price and the currency right after it are "filled", not a variance', $s['log'][1]['v'] === 'fill' && $s['log'][0]['v'] === 'fill' && $s['log'][0]['f'] === 'c' && $eq($s['log'][0]['d'], 378 - 4.2) && $eq(ccc_total($s['opts'][1], $s['fx']), 378) && $adds($s));
$q = ccc_apply($s, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'p', 'v' => 4.3]], 'raj', $at(20));
ok('the price changed a moment later is a variance at once', $q['log'][0]['v'] === 'price' && $eq($q['log'][0]['d'], 9) && $adds($q));
ok('the currency changed later, or by someone else, is a variance', ccc_apply($s, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'x', 'v' => 5]], 'raj', $at(5000))['log'][0]['v'] === 'duty' && ccc_apply($s, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'x', 'v' => 5]], 'amit', $at(30))['log'][0]['v'] === 'duty' && ccc_apply($s, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'x', 'v' => 5]], 'raj', $at(30))['log'][0]['v'] === 'fill' && ccc_apply($s, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'c', 'v' => 'CNY']], 'raj', $at(30))['log'][0]['v'] === 'cur');
$s = ccc_apply($s, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'p', 'v' => 4.5]], 'raj', $at(600));
ok('price 4.2 → 4.5 $ = +₹27', $s['log'][0]['v'] === 'price' && $s['log'][0]['a'] == 4.2 && $s['log'][0]['b'] == 4.5 && $s['log'][0]['cb'] === 'USD' && $eq($s['log'][0]['d'], 27) && $eq($s['log'][0]['t'], 405) && $adds($s));
$n = count($s['log']);
$b = ccc_apply($s, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'p', 'v' => '']], 'raj', $at(700));
ok('emptied: taken out of the cost as "filled", not as a saving', $b['log'][0]['v'] === 'fill' && $eq($b['log'][0]['d'], -405) && count($b['log']) === $n + 1 && $adds($b));
$s = ccc_apply($s, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'p', 'v' => 5]], 'raj', $at(800));
$c = ccc_apply($s, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'q', 'v' => 2], ['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'x', 'v' => 10], ['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'sp', 'v' => 'Cu 150 W']], 'raj', $at(900));
ok('qty, duty, spec', array_column(array_slice($c['log'], 0, 3), 'f') === ['sp', 'x', 'q'] && !isset($c['log'][0]['v']) && $c['log'][1]['v'] === 'duty' && $c['log'][2]['v'] === 'qty' && $eq(ccc_total($c['opts'][1], $c['fx']), 990) && $adds($c));
ok('currency and quantity of a box without a price: kept, but not in the log', (function () use ($s, $pl, $at) { $x = ccc_apply($s, [['t' => 'cell', 'o' => 'o1', 'i' => $pl, 'f' => 'c', 'v' => 'CNY'], ['t' => 'cell', 'o' => 'o1', 'i' => $pl, 'f' => 'q', 'v' => 3]], 'raj', $at(10)); return $x['opts'][0]['cells'][$pl] == ['c' => 'CNY', 'q' => 3] && count($x['log']) === count($s['log']); })());
ok('the same value again is no change', count(ccc_apply($c, [['t' => 'cell', 'o' => 'c1', 'i' => $m, 'f' => 'q', 'v' => '2']], 'raj', $at(2000))['log']) === count($c['log']));

$r = ccc_rates($c, ['USD' => 91, 'CNY' => 12.5, 'EUR' => 99], 'live rate', $at(3000));
ok('the rate moved: only the option with $ in it, 11 $ × ₹1', $r['log'][0]['k'] === 'fx' && $r['log'][0]['v'] === 'fx' && $r['log'][0]['o'] === 'c1' && $eq($r['log'][0]['d'], 11) && ($r['log'][1]['k'] ?? '') === 'cell' && $r['fx'] == ['USD' => 91, 'CNY' => 12.5] && $adds($r));
ok('the same rate: nothing', ccc_rates($r, ['USD' => 91, 'CNY' => 12.5], 'live rate', $at(4000)) === $r);
$z = ccc_new(['our' => [], 'comp' => [], 'items' => [['n' => 'Motor', 'c' => ['p' => 5, 'c' => 'USD']]]], 's0123456789', 'raj', $T, []);
$z = ccc_rates($z, $FX, 'live rate', $at(60));
ok('no rate at the start (no internet): the first rate is not a variance', $z['log'][0]['v'] === 'fill' && $eq(ccc_total($z['opts'][1], $z['fx']), 450) && $adds($z) && $z['name'] === 'Dixon 1 vs Competitor 1');

$o = ccc_apply($r, [['t' => 'optadd', 's' => 'c', 'o' => 'c2', 'from' => 'c1', 'set' => ['n' => 'China motor']], ['t' => 'cell', 'o' => 'c2', 'i' => $m, 'f' => 'c', 'v' => 'CNY'], ['t' => 'cell', 'o' => 'c2', 'i' => $m, 'f' => 'p', 'v' => 30]], 'raj', $at(5000));
$NL = [['o' => 'o1', 's' => 'o', 'n' => 'Option 3'], ['o' => 'o2', 's' => 'o', 'n' => 'Option 3'], ['o' => 'o3', 's' => 'o', 'm' => 'G75'], ['o' => 'c1', 's' => 'c'], ['o' => 'c2', 's' => 'c', 'n' => 'Option 2']];
ok('the name of an option says whose it is, never two alike (as utils/ccc.js)', array_map(fn($o) => ccc_opt_name($o, $NL), $NL) === ['Dixon · Option 3 (1)', 'Dixon · Option 3 (2)', 'G75', 'Competitor 1', 'Competitor · Option 2']);
ok('an option as a copy, with its own spec and price; the first one stays', count($o['opts']) === 3 && ccc_opt_name($o['opts'][2], $o['opts']) === 'Midea MT80 · China motor' && $eq(ccc_total($o['opts'][2], $o['fx']), 2 * 30 * 12.5 * 1.1) && $eq(ccc_total($o['opts'][1], $o['fx']), 2 * 5 * 91 * 1.1) && $adds($o));
ok('the same new item / option sent twice is added once', count(ccc_apply($o, [['t' => 'optadd', 's' => 'c', 'o' => 'c2', 'from' => 'c1'], ['t' => 'items', 'items' => [['i' => $pl, 'n' => 'Plastic']]]], 'raj', $at(5001))['log']) === count($o['log']));
$y = ccc_apply($o, [['t' => 'optadd', 's' => 'c', 'o' => 'c3', 'from' => 'c2', 'set' => ['n' => 'India']], ['t' => 'cell', 'o' => 'c3', 'i' => $m, 'f' => 'p', 'v' => 7.1, 'c' => 'USD']], 'raj', $at(5100));
ok('a price with its currency is one change; on a copy made today the first one sets it up', $y['log'][0]['v'] === 'fill' && $y['log'][0]['ca'] === 'CNY' && $y['log'][0]['cb'] === 'USD' && ($y['log'][1]['k'] ?? '') === 'opt+' && $adds($y));
ok('the next price of it, or the first on another day, is a variance', ccc_apply($y, [['t' => 'cell', 'o' => 'c3', 'i' => $m, 'f' => 'p', 'v' => 7.5]], 'raj', $at(5200))['log'][0]['v'] === 'price' && ccc_apply($y, [['t' => 'cell', 'o' => 'c3', 'i' => $m, 'f' => 'q', 'v' => 3]], 'raj', $at(86400 + 5200))['log'][0]['v'] === 'qty');
$o = ccc_apply($o, [['t' => 'optset', 'o' => 'o1', 'set' => ['m' => 'GLWS800', 'mid' => 'm2']], ['t' => 'itemdel', 'i' => $m], ['t' => 'item', 'i' => $pl, 'n' => 'Plastic parts'], ['t' => 'items', 'items' => [['i' => 'i9', 'n' => 'Packing']]], ['t' => 'name', 'v' => 'Lloyd study']], 'raj', $at(6000));
ok('model changed, item out of every option, renamed, added', $o['opts'][0]['m'] === 'GLWS800' && array_column($o['items'], 'n') === ['Plastic parts', 'Packing'] && $o['items'][1]['i'] === 'i9' && ccc_total($o['opts'][1], $o['fx']) === 0.0 && !isset($o['opts'][0]['cells'][$m]) && $o['name'] === 'Lloyd study' && $adds($o));
$o = ccc_apply($o, [['t' => 'optdel', 'o' => 'c1']], 'raj', $at(7000)); ok('an option removed', array_column($o['opts'], 'o') === ['o1', 'c2']);
$o = ccc_apply($o, [['t' => 'fx', 'live' => false, 'rates' => ['USD' => 88, 'CNY' => 12]]], 'raj', $at(8000)); ok('a fixed rate', $o['fxLive'] === false && $o['fx'] == ['USD' => 88, 'CNY' => 12]);

$no = function (array $ops) use ($o): string { try { ccc_apply($o, $ops, 'raj', '2027-01-02 12:00:00'); } catch (InvalidArgumentException $e) { return $e->getMessage(); } return ''; };
ok('refused: not a number, unknown item / option, the last option of a side, a rate of 0, an unknown change', str_contains($no([['t' => 'cell', 'o' => 'o1', 'i' => $pl, 'f' => 'p', 'v' => 'abc']]), 'not a number') && $no([['t' => 'cell', 'o' => 'o1', 'i' => 'zz', 'f' => 'p', 'v' => 1]]) !== '' && $no([['t' => 'cell', 'o' => 'c1', 'i' => $pl, 'f' => 'p', 'v' => 1]]) !== '' && $no([['t' => 'optdel', 'o' => 'o1']]) !== '' && $no([['t' => 'fx', 'live' => false, 'rates' => ['USD' => 0]]]) !== '' && $no([['t' => 'boom']]) !== '');
// 02-01-2027 (plant: "isme category add kar do")
$w = ccc_new(['our' => ['b' => 'A'], 'comp' => ['b' => 'B'], 'items' => [['i' => 'm1', 'n' => 'Motor', 'o' => ['p' => 100]]]], 's0123456789', 'raj', $T, $FX); $n = count($w['log']);
$w = ccc_apply($w, [['t' => 'item', 'i' => 'm1', 'g' => ' Motors ']], 'raj', $T); ok('a category is put on an item, the name and the cost stay', $w['items'][0] === ['i' => 'm1', 'n' => 'Motor', 'g' => 'Motors'] && count($w['log']) === $n + 1 && $w['log'][0]['f'] === 'g' && $w['log'][0]['b'] === 'Motors' && $adds($w));
$w = ccc_apply($w, [['t' => 'item', 'i' => 'm1', 'g' => 'Motors'], ['t' => 'item', 'i' => 'm1', 'g' => '', 'n' => 'Drive motor']], 'raj', $T); ok('the same one again is no change; an empty one takes it off, with a new name in the same step', $w['items'][0] === ['i' => 'm1', 'n' => 'Drive motor'] && count($w['log']) === $n + 3);
// 02-01-2027 (plant: "spec jaise CCM me popup padhta hai"): the parameters of an item and the readings of every option
$w = ccc_new(['our' => ['b' => 'A'], 'comp' => ['b' => 'B'], 'items' => [['i' => 'm1', 'n' => 'Motor', 'ps' => [['k' => 'pw', 'n' => 'Power', 'u' => 'W'], ['k' => 'pw', 's' => '180 ± 5'], ['n' => 'no key']], 'o' => ['p' => 100, 'r' => ['pw' => ' 180 ', 'x<' => 'no', 'e' => '']]]]], 's0123456789', 'raj', $T, $FX);
ok('an item with its parameters and our reading', $w['items'][0]['ps'] === [['k' => 'pw', 'n' => 'Power', 'u' => 'W', 's' => '180 ± 5']] && $w['opts'][0]['cells']['m1']['r'] === ['pw' => '180'] && $adds($w)); $n = count($w['log']);
$w = ccc_apply($w, [['t' => 'pars', 'i' => 'm1', 'set' => [['k' => 'rpm', 'n' => 'Speed', 'u' => 'rpm']]], ['t' => 'cell', 'o' => 'c1', 'i' => 'm1', 'f' => 'r', 'k' => 'pw', 'v' => '170'], ['t' => 'cell', 'o' => 'c1', 'i' => 'm1', 'f' => 'r', 'k' => 'rpm', 'v' => '1280']], 'raj', $at(10));
ok('a reading filled the first time: kept, nothing in the log', $w['opts'][1]['cells']['m1'] === ['r' => ['pw' => '170', 'rpm' => '1280']] && count($w['log']) === $n && count($w['items'][0]['ps']) === 2);
$w = ccc_apply($w, [['t' => 'cell', 'o' => 'c1', 'i' => 'm1', 'f' => 'r', 'k' => 'pw', 'v' => '175']], 'raj', $at(20));
ok('a reading that is changed is in the log without a cost', $w['log'][0]['f'] === 'r' && $w['log'][0]['pn'] === 'Power' && $w['log'][0]['a'] === '170' && $w['log'][0]['b'] === '175' && !isset($w['log'][0]['v']) && $w['log'][0]['d'] === 0.0 && $adds($w));
$w2 = ccc_apply($w, [['t' => 'optadd', 's' => 'c', 'o' => 'c2', 'from' => 'c1'], ['t' => 'pardel', 'i' => 'm1', 'k' => 'pw'], ['t' => 'cell', 'o' => 'c1', 'i' => 'm1', 'f' => 'r', 'k' => 'rpm', 'v' => '']], 'raj', $at(30));
ok('a parameter out of every option; a box with nothing left is gone; the copy has the readings', array_column($w2['items'][0]['ps'], 'k') === ['rpm'] && !isset($w2['opts'][0]['cells']['m1']['r']) && !isset($w2['opts'][1]['cells']['m1']) && $w2['opts'][2]['cells']['m1'] === ['r' => ['rpm' => '1280']] && $adds($w2));
try { ccc_apply($w, [['t' => 'cell', 'o' => 'c1', 'i' => 'm1', 'f' => 'r', 'k' => 'zz', 'v' => '1']], 'raj', $T); $e1 = ''; } catch (InvalidArgumentException $e) { $e1 = $e->getMessage(); }
try { ccc_apply($w, [['t' => 'pars', 'i' => 'm1', 'set' => array_map(fn($i) => ['k' => "k$i", 'n' => "P $i"], range(1, 41))]], 'raj', $T); $e2 = ''; } catch (InvalidArgumentException $e) { $e2 = $e->getMessage(); }
ok('refused: a reading of an unknown parameter, more than 40 parameters', str_contains($e1, 'not in the item') && str_contains($e2, '40'));
$h = ccc_head($r); ok('the list keeps the cost in the currency it is written in', $h['opts'][1]['USD'] == 11 && $h['opts'][0]['INR'] == 400 && $h['items'] === 2 && $h['opts'][1]['name'] === 'Midea MT80' && !isset($h['log']));
// a long random run: the effects always add up to the cost
mt_srand(7); $x = ccc_new(['our' => ['b' => 'A'], 'comp' => ['b' => 'B'], 'items' => array_map(fn($i) => ['i' => "i$i", 'n' => "Part $i"], range(1, 9))], 's0123456789', 'raj', $T, $FX); $good = true; $t = 0;
for ($k = 0; $k < 700; $k++) {
    $t += mt_rand(5, 200); $oid = $x['opts'][mt_rand(0, count($x['opts']) - 1)]['o']; $iid = $x['items'][mt_rand(0, count($x['items']) - 1)]['i']; $w = ['raj', 'amit'][mt_rand(0, 1)];
    $op = match (mt_rand(0, 11)) { 0 => ['t' => 'optadd', 's' => 'oc'[mt_rand(0, 1)], 'from' => $oid], 1 => ['t' => 'items', 'o' => $oid, 'items' => [['n' => "New $k", 'o' => ['p' => mt_rand(1, 50), 'c' => 'CNY']]]], 2 => count($x['items']) > 3 ? ['t' => 'itemdel', 'i' => $iid] : ['t' => 'name', 'v' => "N$k"], 3 => ['t' => 'fx', 'live' => false, 'rates' => ['USD' => mt_rand(80, 99), 'CNY' => mt_rand(11, 15)]], 4 => ['t' => 'optdel', 'o' => $oid], 5 => ['t' => 'cell', 'o' => $oid, 'i' => $iid, 'f' => 'c', 'v' => CCC_CUR[mt_rand(0, 2)]], 6 => ['t' => 'cell', 'o' => $oid, 'i' => $iid, 'f' => 'q', 'v' => mt_rand(0, 4)], 7 => ['t' => 'cell', 'o' => $oid, 'i' => $iid, 'f' => 'x', 'v' => mt_rand(0, 20)], default => ['t' => 'cell', 'o' => $oid, 'i' => $iid, 'f' => 'p', 'v' => mt_rand(0, 9) ? mt_rand(1, 900) / 10 : ''] };
    try { $x = ccc_apply($x, [$op], $w, $at($t)); } catch (InvalidArgumentException $e) { continue; }
    if (empty($x['cut']) && !$adds($x)) { $good = false; echo "   at $k: " . json_encode($op) . "\n"; break; }
}
ok('700 random changes: cost = the sum of the effects, every time (' . count($x['log']) . ' lines)', $good);
echo $fail ? "\n$fail FAILED\n" : "\nAll ok\n"; exit($fail ? 1 : 0);
