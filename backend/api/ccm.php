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
 *   28-12-2026: a part also has spec and the competitor's cMat, cSpec, cWt, cQpa; cmp {our, comp} = the two names over the columns
 * GET                                → { ok, doc }   (fxAuto on: the currencies take the live rate, refreshed hourly)
 * GET ?fx=1                          → { ok, live: {at, upd, src, rates: {USD: ₹ …}} }   25-12-2026 (plant: "usd ko live uthao")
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
            'cWt' => ccm_n($p['cWt'] ?? 0, 100000), 'cQpa' => ccm_n($p['cQpa'] ?? 0, 10000), 'alt' => ccm_t($p['alt'] ?? '', 400),   // alt: the alternates of the SAP BOM (text only)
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
    return ['cmp' => (object)['our' => ccm_t($cmp['our'] ?? '', 60), 'comp' => ccm_t($cmp['comp'] ?? '', 60)], 'fxAuto' => !empty($in['fxAuto']), 'mats' => $mats, 'fx' => (object)$fx, 'parts' => $parts, 'boms' => (object)$boms, 'ohd' => $ohd];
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
