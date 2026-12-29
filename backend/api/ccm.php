<?php
/**
 * ccm.php (25-12-2026, plant: "ek or module add kro CCM cost comparison type se — washing machine me PP / ABS material lgta
 * hai, kuch molding parts hm bnate hain, cost change hoti rehti hai, motor ki cost dollar me hoti hai, to variance aata
 * rhega RM ki cost ka … model master tumhare pass hai, hme cost ke liye bnana hai jisme hm PP cost ya jo bhi cost hain
 * woh fill kre or hme pura mil jaye … admin pr hi rkhna").
 * The material cost of every model (store 'ccm'), the admin or a management login with the page 'ccm':
 *   mats   raw materials  [{id, name, rate}]                         ₹ a kg (PP, ABS, HIPS …)
 *   fx     currencies     {USD: 85.6, EUR: …}                         ₹ for 1 unit
 *   parts  part list      [{id, code, name, kind, mat, wt, qpa, scrap, proc, price, cur, note}]   (qpa: pieces a machine takes)
 *          kind mould: wt g × (1 + scrap %) of material mat at its ₹/kg + proc ₹ a piece (moulding conversion)
 *          kind bop  : bought out — price in cur (INR / USD …) × fx (+ proc ₹ a piece: freight, duty …)
 *          kind other: price ₹ a piece
 *          (bop / other: + loss % (attrition) + adder % (freight, duty, sourcing) on the price)
 *          kind assy : a sub-assembly (a PCBA …) — sub [{part, qty}] + smt, tht, test ₹ a piece (+ proc)
 *   ohd    price build-up % — matOh, mfgOh, sga, profit, freight
 *   boms   {model id of the Model master: {rows: [{part, qty}], extra: ₹ a set, note}}
 *   vers   rate versions — the rates and part prices kept on a day [{id, name, at, by, mats:{id:rate}, fx:{}, parts:{id:{...}}}]
 *          the comparison takes two of them (or now) and splits the change of every model by material, currency and part
 *   28-12-2026: a part also has spec and the competitor's cMat, cSpec, cWt, cQpa; cmp {our, comp} = the two names over the columns;
 *              specs [{n, u, s, o, c}] = the readings of the part: parameter, unit, spec, ours, the competitor's
 * GET                                → { ok, doc }   (fxAuto on: the currencies take the live rate, refreshed hourly)
 * GET ?fx=1                          → { ok, live: {at, upd, src, rates: {USD: ₹ …}} }   25-12-2026 (plant: "usd ko live uthao")
 * GET ?cmps=1 / ?cmp=ID              → the kept comparisons (28-12-2026) / one with its rows — store 'ccm_cmp'
 * POST { action:'cmpsave', cmp:{id?, name, note, our, comp, rows, sum} } → kept (id = change that one) · { action:'cmpdel', id } → out of the list
 * POST { action:'save', doc }        → mats, fx, parts, boms replaced (the versions stay)
 * POST { action:'version', name }    → the rates and prices of now kept as a version
 * POST { action:'delversion', id }   → a version removed
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
// 25-12-2026 (plant: "ccm ki ek id bnao jisme bss ccm related"): the admin, or a management login given the page CCM
$me = auth_guard('view', true);
if (PHP_SAPI !== 'cli' && ($me['role'] ?? '') !== 'admin' && !(($me['role'] ?? '') === 'management' && in_array('ccm', array_map('strval', (array)($me['pages'] ?? [])), true))) {
    auth_fail(403, 'Only the admin or a login with the page CCM · Cost comparison can open the costing.');
}
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';

$body = store_begin();
$who = (string)($me['user'] ?? 'admin');
$now = ems_now();
const CCM_DEF = ['mats' => [], 'fx' => [], 'parts' => [], 'boms' => [], 'ohd' => [], 'cmp' => [], 'vers' => [], 'log' => []];
const CCM_SNAP = ['price', 'cur', 'proc', 'wt', 'scrap', 'mat', 'loss', 'adder', 'smt', 'tht', 'test'];

function ccm_t($v, int $max): string { return mb_substr(trim(preg_replace('/[\x00-\x1F\x7F<>]/u', '', (string)$v) ?? ''), 0, $max); }
function ccm_n($v, float $max = 10000000): float { return is_numeric($v) && (float)$v >= 0 && (float)$v <= $max ? round((float)$v, 4) : 0.0; }
function ccm_id($v): string { $s = (string)$v; return preg_match('/^[A-Za-z0-9_-]{1,40}$/', $s) ? $s : 'x' . bin2hex(random_bytes(5)); }
function ccm_cur($v): string { $s = strtoupper(trim((string)$v)); return preg_match('/^[A-Z]{3}$/', $s) ? $s : 'INR'; }

function ccm_src($v): string { return in_array($v, ['in', 'loc', 'imp'], true) ? $v : ''; }
/** 28-12-2026: the readings of a part [{n parameter, u unit, s spec, o ours, c the competitor's}] */
function ccm_specs($v): array
{
    $out = [];
    foreach (array_slice((array)$v, 0, 40) as $r) {
        if (!is_array($r)) continue; $n = ccm_t($r['n'] ?? '', 40); if ($n === '') continue;
        $out[] = ['n' => $n, 'u' => ccm_t($r['u'] ?? '', 12), 's' => ccm_t($r['s'] ?? '', 40), 'o' => ccm_t($r['o'] ?? '', 60), 'c' => ccm_t($r['c'] ?? '', 60)];
    }
    return $out;
}

function ccm_clean(array $in): array
{
    $mats = [];
    foreach (array_slice((array)($in['mats'] ?? []), 0, 300) as $m) {
        if (!is_array($m)) continue; $name = ccm_t($m['name'] ?? '', 40); if ($name === '') continue;
        $mats[] = ['id' => ccm_id($m['id'] ?? ''), 'name' => $name, 'rate' => ccm_n($m['rate'] ?? 0, 100000), 'note' => ccm_t($m['note'] ?? '', 80)];
    }
    $fx = [];
    foreach ((array)($in['fx'] ?? []) as $k => $v) { $c = ccm_cur($k); if ($c !== 'INR' && count($fx) < 20) $fx[$c] = ccm_n($v, 100000); }
    $mid = array_column($mats, 'id');
    $parts = [];
    foreach (array_slice((array)($in['parts'] ?? []), 0, 5000) as $p) {
        if (!is_array($p)) continue; $name = ccm_t($p['name'] ?? '', 80); if ($name === '') continue;
        $kind = in_array($p['kind'] ?? '', ['mould', 'bop', 'other', 'assy'], true) ? $p['kind'] : 'other';
        $parts[] = ['id' => ccm_id($p['id'] ?? ''), 'code' => ccm_t($p['code'] ?? '', 40), 'name' => $name, 'kind' => $kind,
            'mat' => in_array((string)($p['mat'] ?? ''), $mid, true) ? (string)$p['mat'] : '', 'wt' => ccm_n($p['wt'] ?? 0, 100000),
            'scrap' => ccm_n($p['scrap'] ?? 0, 100), 'proc' => ccm_n($p['proc'] ?? 0, 1000000), 'price' => ccm_n($p['price'] ?? 0, 10000000),
            'qpa' => ccm_n(is_numeric($p['qpa'] ?? null) ? $p['qpa'] : 1, 10000),   // 26-12-2026: quantity per assembly (one machine)
            'spec' => ccm_t($p['spec'] ?? '', 120), 'cMat' => ccm_t($p['cMat'] ?? '', 40), 'cSpec' => ccm_t($p['cSpec'] ?? '', 120),   // 28-12-2026: our spec, and the competitor's part
            'cWt' => ccm_n($p['cWt'] ?? 0, 100000), 'cQpa' => ccm_n($p['cQpa'] ?? 0, 10000), 'alt' => ccm_t($p['alt'] ?? '', 400), 'specs' => ccm_specs($p['specs'] ?? []),
            'src' => ccm_src($p['src'] ?? ''), 'from' => ccm_t($p['from'] ?? '', 40), 'cSrc' => ccm_src($p['cSrc'] ?? ''), 'cFrom' => ccm_t($p['cFrom'] ?? '', 40),
            'ag' => ccm_t($p['ag'] ?? '', 60), 'pri' => (int)ccm_n($p['pri'] ?? 0, 99), 'strat' => ccm_t($p['strat'] ?? '', 4), 'use' => ccm_n($p['use'] ?? 0, 100),   // the alternates of SAP: group, priority, strategy, usage %
            // in-house / local / import and from where   // alt: the alternates of the SAP BOM (text only)
            'cur' => ccm_cur($p['cur'] ?? 'INR'), 'note' => ccm_t($p['note'] ?? '', 120), 'grp' => ccm_t($p['grp'] ?? '', 30),
            'loss' => ccm_n($p['loss'] ?? 0, 100), 'adder' => ccm_n($p['adder'] ?? 0, 300),
            'smt' => ccm_n($p['smt'] ?? 0, 1000000), 'tht' => ccm_n($p['tht'] ?? 0, 1000000), 'test' => ccm_n($p['test'] ?? 0, 1000000), 'sub' => is_array($p['sub'] ?? null) ? $p['sub'] : []];
    }
    $pid = array_flip(array_column($parts, 'id'));
    foreach ($parts as &$p) {   // a sub-assembly's parts: only parts of the list, never itself
        $sub = [];
        if ($p['kind'] === 'assy') foreach (array_slice($p['sub'], 0, 400) as $r) {
            if (!is_array($r) || !isset($pid[(string)($r['part'] ?? '')]) || (string)$r['part'] === $p['id']) continue;
            $q = ccm_n($r['qty'] ?? 0, 100000); if ($q > 0) $sub[] = ['part' => (string)$r['part'], 'qty' => $q];
        }
        $p['sub'] = $sub;
    }
    unset($p);
    $boms = [];
    foreach ((array)($in['boms'] ?? []) as $k => $b) {
        if (!is_array($b) || count($boms) >= 3000 || !preg_match('/^[A-Za-z0-9_-]{1,40}$/', (string)$k)) continue;
        $rows = [];
        foreach (array_slice((array)($b['rows'] ?? []), 0, 400) as $r) {
            if (!is_array($r) || !isset($pid[(string)($r['part'] ?? '')])) continue;
            $q = ccm_n($r['qty'] ?? 0, 10000); if ($q <= 0) continue;
            $rows[] = ['part' => (string)$r['part'], 'qty' => $q];
        }
        $extra = ccm_n($b['extra'] ?? 0, 1000000);
        if ($rows || $extra > 0) $boms[(string)$k] = ['rows' => $rows, 'extra' => $extra, 'note' => ccm_t($b['note'] ?? '', 120)];
    }
    $ohd = [];
    foreach (['matOh', 'mfgOh', 'sga', 'profit', 'freight'] as $k) $ohd[$k] = ccm_n(($in['ohd'] ?? [])[$k] ?? 0, 500);
    $cmp = is_array($in['cmp'] ?? null) ? $in['cmp'] : [];
    return ['cmp' => (object)['our' => ccm_t($cmp['our'] ?? '', 60), 'comp' => ccm_t($cmp['comp'] ?? '', 60), 'id' => preg_match('/^c[0-9a-f]{8,20}$/', (string)($cmp['id'] ?? '')) ? (string)$cmp['id'] : '', 'name' => ccm_t($cmp['name'] ?? '', 80)], 'fxAuto' => !empty($in['fxAuto']), 'mats' => $mats, 'fx' => (object)$fx, 'parts' => $parts, 'boms' => (object)$boms, 'ohd' => $ohd];
}

/** a kept comparison (28-12-2026): our machine and the competitor's part by part, as it stood when it was saved */
function ccm_cmp_clean(array $c): array
{
    $rows = [];
    foreach (array_slice((array)($c['rows'] ?? []), 0, 3000) as $r) {
        if (!is_array($r)) continue; $name = ccm_t($r['name'] ?? '', 80); if ($name === '') continue;
        $rows[] = ['id' => ccm_id($r['id'] ?? ''), 'code' => ccm_t($r['code'] ?? '', 40), 'name' => $name, 'grp' => ccm_t($r['grp'] ?? '', 30), 'kind' => ccm_t($r['kind'] ?? '', 8), 'om' => ccm_t($r['om'] ?? '', 40), 'cm' => ccm_t($r['cm'] ?? '', 40),
            'ow' => ccm_n($r['ow'] ?? 0, 100000), 'oq' => ccm_n($r['oq'] ?? 0, 10000), 'cw' => ccm_n($r['cw'] ?? 0, 100000), 'cq' => ccm_n($r['cq'] ?? 0, 10000), 'os' => ccm_src($r['os'] ?? ''), 'of' => ccm_t($r['of'] ?? '', 40), 'cs' => ccm_src($r['cs'] ?? ''), 'cf' => ccm_t($r['cf'] ?? '', 40),
            'ospec' => ccm_t($r['ospec'] ?? '', 120), 'cspec' => ccm_t($r['cspec'] ?? '', 120), 'specs' => ccm_specs($r['specs'] ?? [])];
    }
    $s = (array)($c['sum'] ?? []);
    return ['name' => ccm_t($c['name'] ?? '', 80), 'note' => ccm_t($c['note'] ?? '', 200), 'our' => ccm_t($c['our'] ?? '', 60), 'comp' => ccm_t($c['comp'] ?? '', 60), 'sum' => ['parts' => count($rows), 'n' => (int)ccm_n($s['n'] ?? 0, 5000), 'o' => ccm_n($s['o'] ?? 0), 'c' => ccm_n($s['c'] ?? 0)], 'rows' => $rows];
}
/** the list of the kept comparisons, newest first, without their rows (a removed one stays in the store, marked) */
function ccm_cmps(array $d): array
{
    $l = array_values(array_filter((array)($d['list'] ?? []), fn($c) => is_array($c) && empty($c['del'])));
    usort($l, fn($a, $b) => strcmp((string)($b['upd'] ?? ''), (string)($a['upd'] ?? '')));
    // 29-12-2026: oa / ca = everything filled on a side (g), also of the comparisons kept before
    return array_map(function ($c) { $oa = 0.0; $ca = 0.0; foreach ((array)($c['rows'] ?? []) as $r) { $oa += (float)($r['ow'] ?? 0) * (float)($r['oq'] ?? 0); $ca += (float)($r['cw'] ?? 0) * (float)($r['cq'] ?? 0); } $c['sum'] = (array)($c['sum'] ?? []) + ['parts' => 0, 'n' => 0]; $c['sum']['oa'] = round($oa, 1); $c['sum']['ca'] = round($ca, 1); unset($c['rows']); return $c; }, $l);
}

/** the live currency rates (₹ for 1 unit), from open.er-api.com, kept an hour in store 'ccm_fx' → array | null */
function ccm_live_fx(bool $force = false): ?array
{
    $c = store_read('ccm_fx', []);
    if (!$force && !empty($c['rates']) && time() - (int)($c['ts'] ?? 0) < 3600) return $c;
    $get = function (string $url): ?string {
        if (!function_exists('curl_init')) { $r = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 8]])); return $r === false ? null : $r; }
        $h = curl_init($url);
        curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_FOLLOWLOCATION => true]);
        $r = curl_exec($h); $ok = $r !== false && curl_getinfo($h, CURLINFO_HTTP_CODE) === 200; curl_close($h);
        return $ok ? (string)$r : null;
    };
    $raw = $get('https://open.er-api.com/v6/latest/USD') ?? $get('http://open.er-api.com/v6/latest/USD');
    $j = $raw ? json_decode($raw, true) : null;
    $inr = (float)($j['rates']['INR'] ?? 0);
    if (!is_array($j) || ($j['result'] ?? '') !== 'success' || $inr <= 0) return !empty($c['rates']) ? $c + ['stale' => true] : null;
    $rates = [];
    foreach (['USD', 'EUR', 'CNY', 'JPY', 'GBP', 'KRW', 'THB', 'SGD', 'AED', 'HKD', 'TWD', 'MYR', 'VND'] as $k) { $v = (float)($j['rates'][$k] ?? 0); if ($v > 0) $rates[$k] = round($inr / $v, 4); }
    $c = ['ts' => time(), 'at' => ems_now(), 'upd' => (string)($j['time_last_update_utc'] ?? ''), 'src' => 'open.er-api.com (ExchangeRate-API)', 'rates' => $rates];
    store_update('ccm_fx', fn() => $c, []);
    return $c;
}

function ccm_doc(array $d): array { $d += CCM_DEF; foreach (['boms', 'fx', 'ohd', 'cmp'] as $k) if (is_array($d[$k]) && !$d[$k]) $d[$k] = (object)[]; return $d; }
$send = function (array $d) { echo json_encode(['ok' => true, 'doc' => ccm_doc($d)], JSON_UNESCAPED_UNICODE); exit; };
$log = function (array $d, string $what) use ($who, $now) { $l = (array)($d['log'] ?? []); array_unshift($l, ['at' => $now, 'by' => $who, 'what' => mb_substr($what, 0, 160)]); $d['log'] = array_slice($l, 0, 60); return $d; };

if ($body === null && isset($_GET['fx'])) { $l = ccm_live_fx(!empty($_GET['force'])); echo json_encode(['ok' => (bool)$l, 'live' => $l, 'error' => $l ? null : 'The live rate could not be read (no internet on the server?)'], JSON_UNESCAPED_UNICODE); exit; }
// 28-12-2026 (plant: "comparison save ho"): the kept comparisons, in a store of their own
$out = function (array $x) { echo json_encode(['ok' => true] + $x, JSON_UNESCAPED_UNICODE); exit; };
if ($body === null && isset($_GET['cmps'])) $out(['cmps' => ccm_cmps(store_read('ccm_cmp', ['list' => []]))]);
if ($body === null && isset($_GET['cmp'])) {
    foreach ((array)(store_read('ccm_cmp', ['list' => []])['list'] ?? []) as $c) if (($c['id'] ?? '') === (string)$_GET['cmp'] && empty($c['del'])) $out(['cmp' => $c]);
    store_fail(404, 'This comparison is not in the list any more');
}
if ($body === null) {
    $d = store_read('ccm', CCM_DEF);
    if (!empty($d['fxAuto'])) {   // the currencies follow the live rate (an hour old at most)
        $l = ccm_live_fx();
        $fx = (array)($d['fx'] ?? []); $ch = false;
        foreach ($fx as $k => $v) if (isset($l['rates'][$k]) && abs((float)$v - $l['rates'][$k]) > 0.00005) { $fx[$k] = $l['rates'][$k]; $ch = true; }
        if ($ch) $d = store_update('ccm', function (array $x) use ($l) { foreach ((array)($x['fx'] ?? []) as $k => $v) if (isset($l['rates'][$k])) $x['fx'][$k] = $l['rates'][$k]; $x['fxAt'] = $l['at']; return $x; }, CCM_DEF);
        if ($l) $d['fxLive'] = $l;
    }
    $send($d);
}
$act = (string)($body['action'] ?? '');
if ($act === 'save') {
    $c = ccm_clean(is_array($body['doc'] ?? null) ? $body['doc'] : store_fail(400, 'doc missing'));
    $what = ccm_t($body['what'] ?? '', 160) ?: 'saved';
    $send(store_update('ccm', fn(array $d) => $log(array_merge(ccm_doc($d), $c), $what), CCM_DEF));
}
if ($act === 'cmpsave') {
    $c = ccm_cmp_clean(is_array($body['cmp'] ?? null) ? $body['cmp'] : store_fail(400, 'comparison missing'));
    if ($c['name'] === '') store_fail(400, 'Give the comparison a name');
    if (!$c['rows']) store_fail(400, 'Nothing is filled yet: write weights, material or readings first');
    $id = (string)($body['cmp']['id'] ?? ''); $got = null;
    store_update('ccm_cmp', function (array $d) use ($c, $id, $who, $now, &$got) {
        $l = array_values((array)($d['list'] ?? []));
        foreach ($l as $i => $x) if ($id !== '' && ($x['id'] ?? '') === $id && empty($x['del'])) { $l[$i] = $got = ['id' => $id, 'at' => $x['at'] ?? $now, 'by' => $who, 'upd' => $now] + $c; $d['list'] = $l; return $d; }
        if (count(array_filter($l, fn($x) => empty($x['del']))) >= 200) store_fail(400, '200 comparisons are kept: remove an old one first');
        $l[] = $got = ['id' => 'c' . bin2hex(random_bytes(5)), 'at' => $now, 'by' => $who, 'upd' => $now] + $c; $d['list'] = $l; return $d;
    }, ['list' => []]);
    unset($got['rows']); $out(['cmp' => $got]);
}
if ($act === 'cmpdel') {
    $id = (string)($body['id'] ?? '');
    $out(['cmps' => ccm_cmps(store_update('ccm_cmp', function (array $d) use ($id, $who, $now) { foreach ((array)($d['list'] ?? []) as $i => $c) if (($c['id'] ?? '') === $id) $d['list'][$i]['del'] = "$now $who"; return $d; }, ['list' => []]))]);
}
if ($act === 'version') {
    $name = ccm_t($body['name'] ?? '', 40);
    if ($name === '') store_fail(400, 'A name is needed (e.g. Dec-2026)');
    $send(store_update('ccm', function (array $d) use ($name, $who, $now, $log) {
        $d = ccm_doc($d);
        $v = ['id' => 'v' . bin2hex(random_bytes(4)), 'name' => $name, 'at' => $now, 'by' => $who,
              'mats' => (object)array_column((array)$d['mats'], 'rate', 'id'), 'fx' => (object)(array)$d['fx'], 'parts' => (object)[]];
        $pp = [];
        foreach ((array)$d['parts'] as $p) { $x = []; foreach (CCM_SNAP as $k) if (array_key_exists($k, $p)) $x[$k] = $p[$k]; $pp[$p['id']] = $x; }
        $v['parts'] = (object)$pp;
        $l = (array)$d['vers']; $l[] = $v; $d['vers'] = array_slice($l, -60);
        return $log($d, "rate version \"$name\" kept");
    }, CCM_DEF));
}
if ($act === 'delversion') {
    $id = (string)($body['id'] ?? '');
    $send(store_update('ccm', function (array $d) use ($id, $log) { $d = ccm_doc($d); $n = count((array)$d['vers']); $d['vers'] = array_values(array_filter((array)$d['vers'], fn($v) => ($v['id'] ?? '') !== $id)); return $n === count($d['vers']) ? $d : $log($d, 'rate version removed'); }, CCM_DEF));
}
store_fail(400, 'Unknown action');
