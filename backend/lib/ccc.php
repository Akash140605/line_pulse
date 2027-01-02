<?php
/**
 * CCC · Customer cost comparison (02-01-2027, plant: "CCM jaisa ek CCC bana do, customer cost comparison — aadhi screen me Dixon ka,
 * aadhi me competitor ka, upar model selection; alag alag spec daal kar multiple comparison; cost me US aur China dono ki currency
 * daal paye, live dikhti bhi rahe; aur jab jab change kare to variance bhi store hota rahe cost ke hisaab se").
 *
 * A comparison (store 'ccc_<id>'):
 *   id, name, rev, at, by, upd, updBy
 *   fx     {USD, CNY}  ₹ for 1 unit as last counted · fxLive: follows the live rate · fxAt: when it was last taken
 *   items  [{i, n name, g group, ps}]                                one list, the same for both sides
 *          ps [{k, n parameter, u unit, s spec}] — what is compared of the item (02-01-2027, plant: "spec jaise CCM me popup padhta
 *          hai"); the readings of it are in the cell of every option
 *   opts   [{o, s 'o' ours | 'c' competitor, b brand / customer, m model, mid id in the Model master, n label, cells {i: cell}}]
 *          several of each side: every option is the whole machine with its own spec and prices
 *   cell   {sp spec in short, r {k: reading}, q qty (none = 1), p price (none = not filled), c INR|USD|CNY (none = INR), x duty + freight %}
 *          cost ₹ = qty × price × ₹ of the currency × (1 + x %)
 *   log    newest first — every change with what it did to the cost of the option:
 *          {at, by, k cell|fx|item+|item-|item|opt+|opt-|opt|head, v, o, s, on option name, i, n item, f field, a before, b after, ca, cb
 *           currency before / after, d ₹ effect, t ₹ of the option after it}
 *          v: price | qty | duty | cur | fx = variance · fill = a price written the first time (and its currency, quantity, duty right after
 *             it), emptied, an item or option added / taken out, the first change of a box on the day its option was made as a copy
 *   The effects add up exactly: cost now = Σ d of the option (as long as nothing was cut from a log of more than CCC_LOG entries).
 * The list of the comparisons (store 'ccc') keeps the head and, per option, the cost in the currency it is written in, so the list
 * can be read at the rate of now. A change comes as OPERATIONS on the comparison, applied under the store's lock: two people on the
 * same comparison never overwrite each other.
 */
declare(strict_types=1);
require_once __DIR__ . '/store.php';

const CCC_CUR = ['INR', 'USD', 'CNY'];
const CCC_ITEMS = 400;
const CCC_OPTS = 8;       // options a side
const CCC_LOG = 1500;
const CCC_PARS = 40;      // parameters of an item
const CCC_LIST = 300;
const CCC_FILL = 600;     // s: the currency, quantity and duty written this soon after the first price of a box belong to the filling

function ccc_t($v, int $max): string { return mb_substr(trim(preg_replace('/[\x00-\x1F\x7F<>]/u', '', is_scalar($v) ? (string)$v : '') ?? ''), 0, $max); }
function ccc_key($v): string { $s = is_scalar($v) ? (string)$v : ''; return preg_match('/^[a-z][a-z0-9]{1,15}$/', $s) ? $s : ''; }
function ccc_sheet_id($v): string { $s = is_scalar($v) ? (string)$v : ''; return preg_match('/^s[0-9a-f]{10}$/', $s) ? $s : ''; }
/** a number of a box: null = empty, false = not a number */
function ccc_num($v, float $max)
{
    if ($v === null || $v === '') return null;
    if (!is_numeric($v) || (float)$v < 0 || (float)$v > $max) return false;
    return round((float)$v, 4);
}
function ccc_cell($c): array
{
    $c = is_array($c) ? $c : []; $o = [];
    $sp = ccc_t($c['sp'] ?? '', 200); if ($sp !== '') $o['sp'] = $sp;
    foreach ([['q', 100000], ['p', 100000000], ['x', 1000]] as [$k, $max]) { $n = ccc_num($c[$k] ?? null, $max); if ($n !== null && $n !== false) $o[$k] = $n; }
    if (in_array($c['c'] ?? '', ['USD', 'CNY'], true)) $o['c'] = $c['c'];
    $r = []; foreach (is_array($c['r'] ?? null) ? $c['r'] : [] as $k => $v) if (($k = ccc_key($k)) !== '' && ($v = ccc_t($v, 60)) !== '' && count($r) < CCC_PARS) $r[$k] = $v;
    if ($r) $o['r'] = $r;
    return $o;
}
/** the parameters of an item: new ones are added at the end, of a known one the fields that are given change */
function ccc_pars(array $ps, $set): array
{
    foreach (array_slice(is_array($set) ? array_values($set) : [], 0, 2 * CCC_PARS) as $r) {
        if (!is_array($r) || ($k = ccc_key($r['k'] ?? '')) === '') continue;
        $j = -1; foreach ($ps as $x => $p) if ($p['k'] === $k) $j = $x;
        $n = ccc_t($r['n'] ?? '', 40); if ($j < 0) { if ($n === '') continue; if (count($ps) >= CCC_PARS) throw new InvalidArgumentException(CCC_PARS . ' parameters at most on one item'); $ps[] = ['k' => $k, 'n' => $n]; $j = count($ps) - 1; } elseif ($n !== '') $ps[$j]['n'] = $n;
        foreach (['u' => 12, 's' => 40] as $f => $max) if (array_key_exists($f, $r)) { $v = ccc_t($r[$f], $max); if ($v === '') unset($ps[$j][$f]); else $ps[$j][$f] = $v; }
    }
    return array_values($ps);
}
function ccc_cells_out(array $opts): array { foreach ($opts as &$o) $o['cells'] = (object)($o['cells'] ?? []); return $opts; }

/** the same value? null only equals null, numbers as numbers (5 = 5.0), texts letter by letter */
function ccc_same($a, $b): bool { return $a === null || $b === null ? $a === $b : (is_string($a) || is_string($b) ? (string)$a === (string)$b : abs((float)$a - (float)$b) < 0.00005); }
/** ₹ of one box, and in the currency it is written in */
function ccc_cost(?array $c, array $fx): float
{
    if (!$c || !isset($c['p'])) return 0.0;
    $r = ($c['c'] ?? 'INR') === 'INR' ? 1.0 : (float)($fx[$c['c']] ?? 0);
    return ccc_native($c) * $r;
}
function ccc_native(array $c): float { return isset($c['p']) ? (float)($c['q'] ?? 1) * (float)$c['p'] * (1 + (float)($c['x'] ?? 0) / 100) : 0.0; }
function ccc_total(array $opt, array $fx): float { $t = 0.0; foreach ((array)($opt['cells'] ?? []) as $c) $t += ccc_cost((array)$c, $fx); return $t; }
function ccc_own_name(array $o, array $opts): string
{
    $n = trim(($o['b'] ?? '') . ' ' . ($o['m'] ?? '')); $l = (string)($o['n'] ?? ''); $s = ($o['s'] ?? '') === 'c' ? 'Competitor' : 'Dixon';
    if ($n !== '' || $l !== '') return $l !== '' ? ($n !== '' ? $n : $s) . " · $l" : $n;
    $k = 0; foreach ($opts as $x) { if ($x['s'] === $o['s']) $k++; if ($x['o'] === $o['o']) break; }
    return "$s $k";
}
/** the name of an option: its model (without one "Dixon" / "Competitor") and what is written as different; two alike on a side are numbered */
function ccc_opt_name(array $o, array $opts): string
{
    $a = ccc_own_name($o, $opts); $k = 0; $at = 0; foreach ($opts as $x) if ($x['s'] === ($o['s'] ?? '') && ccc_own_name($x, $opts) === $a) { $k++; if ($x['o'] === $o['o']) $at = $k; }
    return $k > 1 ? "$a ($at)" : $a;
}
/** what the list keeps of a comparison */
function ccc_head(array $s): array
{
    $opts = [];
    foreach ($s['opts'] as $o) {
        $cur = ['INR' => 0.0, 'USD' => 0.0, 'CNY' => 0.0]; $n = 0;
        foreach ((array)($o['cells'] ?? []) as $c) { $c = (array)$c; if (!isset($c['p'])) continue; $cur[$c['c'] ?? 'INR'] += ccc_native($c); $n++; }
        $opts[] = ['o' => $o['o'], 's' => $o['s'], 'name' => ccc_opt_name($o, $s['opts']), 'INR' => round($cur['INR'], 4), 'USD' => round($cur['USD'], 4), 'CNY' => round($cur['CNY'], 4), 'n' => $n];
    }
    return ['id' => $s['id'], 'name' => $s['name'], 'at' => $s['at'], 'by' => $s['by'], 'upd' => $s['upd'], 'updBy' => $s['updBy'], 'fx' => $s['fx'], 'fxLive' => !empty($s['fxLive']), 'items' => count($s['items']), 'opts' => $opts];
}

/** a new comparison: {name, our:{b,m,mid}, comp:{b,m}, items:[{n,g,o:cell,c:cell}]} */
function ccc_new(array $in, string $id, string $who, string $now, array $fx): array
{
    $our = (array)($in['our'] ?? []); $comp = (array)($in['comp'] ?? []);
    $s = ['id' => $id, 'name' => ccc_t($in['name'] ?? '', 100), 'rev' => 1, 'at' => $now, 'by' => $who, 'upd' => $now, 'updBy' => $who,
        'fx' => ['USD' => (float)($fx['USD'] ?? 0), 'CNY' => (float)($fx['CNY'] ?? 0)], 'fxLive' => true, 'fxAt' => $now, 'items' => [],
        'opts' => [
            ['o' => 'o1', 's' => 'o', 'b' => ccc_t($our['b'] ?? '', 40), 'm' => ccc_t($our['m'] ?? '', 60), 'mid' => ccc_t($our['mid'] ?? '', 40), 'n' => '', 'cells' => []],
            ['o' => 'c1', 's' => 'c', 'b' => ccc_t($comp['b'] ?? '', 40), 'm' => ccc_t($comp['m'] ?? '', 60), 'mid' => '', 'n' => '', 'cells' => []],
        ], 'log' => []];
    if ($s['name'] === '') $s['name'] = mb_substr(ccc_opt_name($s['opts'][0], $s['opts']) . ' vs ' . ccc_opt_name($s['opts'][1], $s['opts']), 0, 100);
    ccc_log($s, ['k' => 'head', 'f' => 'new', 'b' => $s['name']], $who, $now);
    if (!empty($in['items'])) $s = ccc_apply($s, [['t' => 'items', 'o' => 'o1', 'oc' => 'c1', 'items' => $in['items']]], $who, $now);
    return $s;
}

/** one line of the log, newest first */
function ccc_log(array &$s, array $e, string $who, string $now): void
{
    array_unshift($s['log'], array_filter(['at' => $now, 'by' => $who] + $e, fn($v) => $v !== null && $v !== ''));
    if (count($s['log']) > CCC_LOG) { $s['cut'] = (int)($s['cut'] ?? 0) + count($s['log']) - CCC_LOG; $s['log'] = array_slice($s['log'], 0, CCC_LOG); }
}
/** the box got its first price a moment ago from the same person: its currency, quantity and duty are still being filled, no variance */
function ccc_filling(array $s, string $o, string $i, string $who, string $now): bool
{
    foreach (array_slice($s['log'], 0, 60) as $x) if (($x['k'] ?? '') === 'cell' && ($x['o'] ?? '') === $o && ($x['i'] ?? '') === $i && ($x['f'] ?? '') === 'p')
        return ($x['v'] ?? '') === 'fill' && array_key_exists('b', $x) && ($x['by'] ?? '') === $who && strtotime($now) - strtotime((string)$x['at']) <= CCC_FILL;
    return false;
}
/** the option was made today as a copy, and this field of the box is changed for the first time: the option is being set up, no variance */
function ccc_copied(array $s, string $o, string $i, string $f, string $now): bool
{
    foreach ($s['log'] as $x) {
        if (($x['o'] ?? '') !== $o) continue;
        if (($x['k'] ?? '') === 'cell' && ($x['i'] ?? '') === $i && ($x['f'] ?? '') === $f) return false;
        if (($x['k'] ?? '') === 'opt+') return isset($x['a']) && substr((string)$x['at'], 0, 10) === substr($now, 0, 10);
    }
    return false;
}

/** new ₹ rates on a comparison → the change of every option is written down as the variance of the currency */
function ccc_rates(array $s, array $fx, string $who, string $now): array
{
    $new = $s['fx'];
    foreach (['USD', 'CNY'] as $c) if (isset($fx[$c]) && is_numeric($fx[$c]) && (float)$fx[$c] > 0 && (float)$fx[$c] < 100000) $new[$c] = round((float)$fx[$c], 4);
    if (abs($new['USD'] - $s['fx']['USD']) < 0.00005 && abs($new['CNY'] - $s['fx']['CNY']) < 0.00005) return $s;
    $old = $s['fx']; $s['fx'] = $new; $s['fxAt'] = $now;
    $v = $old['USD'] > 0 && $old['CNY'] > 0 ? 'fx' : 'fill';   // no rate before (no internet then): not a variance
    foreach ($s['opts'] as $o) {
        $a = ccc_total($o, $old); $b = ccc_total($o, $new);
        if (abs($b - $a) >= 0.00005) ccc_log($s, ['k' => 'fx', 'v' => $v, 'o' => $o['o'], 's' => $o['s'], 'on' => ccc_opt_name($o, $s['opts']), 'a' => $old, 'b' => $new, 'd' => round($b - $a, 4), 't' => round($b, 4)], $who, $now);
    }
    return $s;
}

/** the operations of one save on a comparison, in order; a wrong one throws (nothing of the save is kept) */
function ccc_apply(array $s, array $ops, string $who, string $now): array
{
    $bad = function (string $m) { throw new InvalidArgumentException($m); };
    $at = function (string $o) use (&$s, $bad): int { foreach ($s['opts'] as $j => $x) if ($x['o'] === $o) return $j; $bad('This option is not in the comparison any more: open it again'); return -1; };
    $it = function (string $i) use (&$s): int { foreach ($s['items'] as $j => $x) if ($x['i'] === $i) return $j; return -1; };
    $nm = function (int $j) use (&$s): array { $o = $s['opts'][$j]; return ['o' => $o['o'], 's' => $o['s'], 'on' => ccc_opt_name($o, $s['opts'])]; };
    foreach ($ops as $op) {
        if (!is_array($op)) continue;
        $t = (string)($op['t'] ?? '');
        if ($t === 'cell') {
            $j = $at((string)($op['o'] ?? '')); $k = $it((string)($op['i'] ?? '')); if ($k < 0) $bad('This item is not in the comparison any more: open it again');
            $i = $s['items'][$k]['i']; $f = (string)($op['f'] ?? ''); $old = (array)($s['opts'][$j]['cells'][$i] ?? []); $raw = $op['v'] ?? null; $cell = $old;
            if ($f === 'r') {   // a reading of a parameter: no cost; a reading that is changed (not the first one) is kept in the log
                $pk = ccc_key($op['k'] ?? ''); $pr = null; foreach ((array)($s['items'][$k]['ps'] ?? []) as $x) if ($x['k'] === $pk) $pr = $x; if (!$pr) $bad('This parameter is not in the item any more: open it again');
                $v = ccc_t($raw, 60); $was = (string)($old['r'][$pk] ?? ''); if ($v === $was) continue;
                if ($v === '') unset($cell['r'][$pk]); else $cell['r'][$pk] = $v; if (empty($cell['r'])) unset($cell['r']);
                if ($cell) $s['opts'][$j]['cells'][$i] = $cell; else unset($s['opts'][$j]['cells'][$i]);
                if ($was !== '') ccc_log($s, ['k' => 'cell'] + $nm($j) + ['i' => $i, 'n' => $s['items'][$k]['n'], 'f' => 'r', 'pn' => $pr['n'], 'u' => $pr['u'] ?? '', 'a' => $was, 'b' => $v, 'd' => 0.0, 't' => round(ccc_total($s['opts'][$j], $s['fx']), 4)], $who, $now);
                continue;
            }
            if ($f === 'sp') { $v = ccc_t($raw, 200); if ($v === '') unset($cell['sp']); else $cell['sp'] = $v; }
            elseif ($f === 'c') { if (!in_array($raw, CCC_CUR, true)) $bad('Currency: ₹, $ or ¥'); if ($raw === 'INR') unset($cell['c']); else $cell['c'] = $raw; }
            elseif (in_array($f, ['q', 'p', 'x'], true)) {
                $v = ccc_num($raw, ['q' => 100000, 'p' => 100000000, 'x' => 1000][$f]); if ($v === false) $bad('"' . ccc_t($raw, 20) . '" is not a number for ' . ['q' => 'the quantity', 'p' => 'the price', 'x' => 'duty / freight %'][$f]);
                if ($v === null) unset($cell[$f]); else $cell[$f] = $v;
                if ($f === 'p' && in_array($op['c'] ?? '', CCC_CUR, true)) { if ($op['c'] === 'INR') unset($cell['c']); else $cell['c'] = $op['c']; }   // the price with its currency: "$4.2"
            } else $bad('Unknown field');
            $val = fn(array $c) => $f === 'c' ? ($c['c'] ?? 'INR') : ($c[$f] ?? null);
            if (ccc_same($val($old), $val($cell)) && ($old['c'] ?? '') === ($cell['c'] ?? '')) continue;
            if ($cell) $s['opts'][$j]['cells'][$i] = $cell; else unset($s['opts'][$j]['cells'][$i]);
            if ($f !== 'sp' && !isset($old['p']) && !isset($cell['p'])) continue;   // no price yet: the quantity, currency or duty moves no cost, nothing to keep
            $d = ccc_cost($cell, $s['fx']) - ccc_cost($old, $s['fx']);
            $v = $f === 'sp' ? '' : (isset($old['p']) !== isset($cell['p']) ? 'fill' : ['q' => 'qty', 'p' => 'price', 'x' => 'duty', 'c' => 'cur'][$f]);
            if ($v !== '' && $v !== 'fill' && (($f !== 'p' && !isset($old[$f]) && ccc_filling($s, $s['opts'][$j]['o'], $i, $who, $now)) || ccc_copied($s, $s['opts'][$j]['o'], $i, $f, $now))) $v = 'fill';
            ccc_log($s, ['k' => 'cell', 'v' => $v] + $nm($j) + ['i' => $i, 'n' => $s['items'][$k]['n'], 'f' => $f, 'a' => $val($old), 'b' => $val($cell)] + ($f === 'p' ? ['ca' => $old['c'] ?? 'INR', 'cb' => $cell['c'] ?? 'INR'] : [])
                + ['d' => round($d, 4), 't' => round(ccc_total($s['opts'][$j], $s['fx']), 4)], $who, $now);
        } elseif ($t === 'items') {   // one or more items, with what is already known of them on the two sides
            $list = array_slice((array)($op['items'] ?? []), 0, CCC_ITEMS); $add = []; $jo = ($op['o'] ?? '') !== '' ? $at((string)$op['o']) : -1; $jc = ($op['oc'] ?? '') !== '' ? $at((string)$op['oc']) : -1;
            $b0 = array_map(fn($o) => ccc_total($o, $s['fx']), $s['opts']);
            foreach ($list as $r) {
                if (!is_array($r)) continue; $n = ccc_t($r['n'] ?? '', 100); if ($n === '') continue;
                if (count($s['items']) >= CCC_ITEMS) $bad(CCC_ITEMS . ' items at most in one comparison');
                $i = ccc_key($r['i'] ?? ''); if ($i !== '' && $it($i) >= 0) continue;   // sent twice (the answer of the first time was lost): it is in already
                if ($i === '') do { $i = 'i' . bin2hex(random_bytes(3)); } while ($it($i) >= 0);
                $s['items'][] = ['i' => $i, 'n' => $n] + (($g = ccc_t($r['g'] ?? '', 40)) !== '' ? ['g' => $g] : []) + (($ps = ccc_pars([], $r['ps'] ?? null)) ? ['ps' => $ps] : []); $add[] = $n;
                foreach ([[$jo, 'o'], [$jc, 'c']] as [$j, $f]) if ($j >= 0 && ($c = ccc_cell($r[$f] ?? null))) $s['opts'][$j]['cells'][$i] = $c;
            }
            if (!$add) continue;
            $text = count($add) === 1 ? $add[0] : count($add) . ' items'; $told = false;
            foreach ($s['opts'] as $j => $o) { $b = ccc_total($o, $s['fx']); if (abs($b - $b0[$j]) < 0.00005) continue; $told = true; ccc_log($s, ['k' => 'item+', 'v' => 'fill'] + $nm($j) + ['n' => $text, 'd' => round($b - $b0[$j], 4), 't' => round($b, 4)], $who, $now); }
            if (!$told) ccc_log($s, ['k' => 'item+', 'n' => $text], $who, $now);
        } elseif ($t === 'item') {
            $k = $it((string)($op['i'] ?? '')); if ($k < 0) $bad('This item is not in the comparison any more: open it again');
            if (array_key_exists('g', $op)) {   // 02-01-2027 (plant: "isme category add kar do"): the category of an item; '' takes it off
                $g = ccc_t($op['g'], 40); $a = (string)($s['items'][$k]['g'] ?? ''); if ($a !== $g) { if ($g === '') unset($s['items'][$k]['g']); else $s['items'][$k]['g'] = $g; ccc_log($s, ['k' => 'item', 'i' => $s['items'][$k]['i'], 'n' => $s['items'][$k]['n'], 'f' => 'g', 'a' => $a, 'b' => $g], $who, $now); }
                if (!isset($op['n'])) continue;
            }
            $n = ccc_t($op['n'] ?? '', 100); if ($n === '') $bad('An item needs a name'); $a = $s['items'][$k]['n']; if ($a === $n) continue;
            $s['items'][$k]['n'] = $n; ccc_log($s, ['k' => 'item', 'i' => $s['items'][$k]['i'], 'n' => $n, 'a' => $a, 'b' => $n], $who, $now);
        } elseif ($t === 'pars') {   // the parameters of an item (name, unit, spec)
            $k = $it((string)($op['i'] ?? '')); if ($k < 0) $bad('This item is not in the comparison any more: open it again');
            $ps = ccc_pars((array)($s['items'][$k]['ps'] ?? []), $op['set'] ?? null); if ($ps) $s['items'][$k]['ps'] = $ps;
        } elseif ($t === 'pardel') {   // a parameter and its readings, out of every option
            $k = $it((string)($op['i'] ?? '')); $pk = ccc_key($op['k'] ?? ''); if ($k < 0 || $pk === '') continue; $i = $s['items'][$k]['i'];
            $ps = array_values(array_filter((array)($s['items'][$k]['ps'] ?? []), fn($p) => $p['k'] !== $pk)); if ($ps) $s['items'][$k]['ps'] = $ps; else unset($s['items'][$k]['ps']);
            foreach ($s['opts'] as $j => $o) if (isset($o['cells'][$i]['r'][$pk])) { unset($s['opts'][$j]['cells'][$i]['r'][$pk]); if (!$s['opts'][$j]['cells'][$i]['r']) unset($s['opts'][$j]['cells'][$i]['r']); if (!$s['opts'][$j]['cells'][$i]) unset($s['opts'][$j]['cells'][$i]); }
        } elseif ($t === 'itemdel') {
            $k = $it((string)($op['i'] ?? '')); if ($k < 0) continue; $x = $s['items'][$k]; array_splice($s['items'], $k, 1); $told = false;
            foreach ($s['opts'] as $j => $o) {
                $c = (array)($o['cells'][$x['i']] ?? []); unset($s['opts'][$j]['cells'][$x['i']]); $d = -ccc_cost($c, $s['fx']); if (abs($d) < 0.00005) continue; $told = true;
                ccc_log($s, ['k' => 'item-', 'v' => 'fill'] + $nm($j) + ['n' => $x['n'], 'd' => round($d, 4), 't' => round(ccc_total($s['opts'][$j], $s['fx']), 4)], $who, $now);
            }
            if (!$told) ccc_log($s, ['k' => 'item-', 'n' => $x['n']], $who, $now);
        } elseif ($t === 'optadd') {   // from: the option it starts as a copy of
            $side = ($op['s'] ?? '') === 'c' ? 'c' : 'o'; if (count(array_filter($s['opts'], fn($o) => $o['s'] === $side)) >= CCC_OPTS) $bad(CCC_OPTS . ' options a side at most');
            $id = ccc_key($op['o'] ?? ''); $has = array_column($s['opts'], 'o'); if ($id !== '' && in_array($id, $has, true)) continue;   // sent twice
            if ($id === '') do { $id = $side . bin2hex(random_bytes(3)); } while (in_array($id, $has, true));
            $from = null; foreach ($s['opts'] as $o) if ($o['o'] === (string)($op['from'] ?? '')) $from = $o;
            $set = (array)($op['set'] ?? []);
            $s['opts'][] = ['o' => $id, 's' => $side, 'b' => ccc_t($set['b'] ?? ($from && $from['s'] === $side ? $from['b'] : ''), 40), 'm' => ccc_t($set['m'] ?? ($from && $from['s'] === $side ? $from['m'] : ''), 60), 'mid' => $side === 'o' ? ccc_t($set['mid'] ?? ($from && $from['s'] === $side ? ($from['mid'] ?? '') : ''), 40) : '', 'n' => ccc_t($set['n'] ?? '', 60), 'cells' => $from['cells'] ?? []];
            $j = count($s['opts']) - 1; $b = ccc_total($s['opts'][$j], $s['fx']);
            ccc_log($s, ['k' => 'opt+', 'v' => 'fill'] + $nm($j) + ['a' => $from ? ccc_opt_name($from, $s['opts']) : null, 'd' => round($b, 4), 't' => round($b, 4)], $who, $now);
        } elseif ($t === 'optset') {
            $j = $at((string)($op['o'] ?? '')); $a = ccc_opt_name($s['opts'][$j], $s['opts']); $set = (array)($op['set'] ?? []);
            foreach (['b' => 40, 'm' => 60, 'mid' => 40, 'n' => 60] as $f => $max) if (array_key_exists($f, $set)) $s['opts'][$j][$f] = ccc_t($set[$f], $max);
            $b = ccc_opt_name($s['opts'][$j], $s['opts']); if ($a !== $b) ccc_log($s, ['k' => 'opt'] + $nm($j) + ['a' => $a, 'b' => $b], $who, $now);
        } elseif ($t === 'optdel') {
            $j = $at((string)($op['o'] ?? '')); $o = $s['opts'][$j];
            if (count(array_filter($s['opts'], fn($x) => $x['s'] === $o['s'])) < 2) $bad('The last option of a side stays');
            $e = ['k' => 'opt-', 'v' => 'fill'] + $nm($j) + ['d' => round(-ccc_total($o, $s['fx']), 4), 't' => 0]; array_splice($s['opts'], $j, 1); ccc_log($s, $e, $who, $now);
        } elseif ($t === 'name') {
            $n = ccc_t($op['v'] ?? '', 100); if ($n === '') $bad('A comparison needs a name'); if ($n === $s['name']) continue;
            ccc_log($s, ['k' => 'head', 'f' => 'name', 'a' => $s['name'], 'b' => $n], $who, $now); $s['name'] = $n;
        } elseif ($t === 'fx') {   // live: true = follow the live rate · else the rates written here stay
            $live = !empty($op['live']); $was = !empty($s['fxLive']); $s['fxLive'] = $live;
            if ($was !== $live) ccc_log($s, ['k' => 'head', 'f' => 'fx', 'a' => $was ? 'live rate' : 'fixed rate', 'b' => $live ? 'live rate' : 'fixed rate'], $who, $now);
            if (!$live || !empty($op['rates'])) foreach (['USD', 'CNY'] as $c) if (isset($op['rates'][$c]) && (ccc_num($op['rates'][$c], 100000) ?: 0) <= 0) $bad("The $c rate must be more than 0");
            $s = ccc_rates($s, (array)($op['rates'] ?? []), $who, $now);
        } else $bad('Unknown change');
    }
    $s['rev'] = (int)($s['rev'] ?? 0) + 1; $s['upd'] = $now; $s['updBy'] = $who;
    return $s;
}
