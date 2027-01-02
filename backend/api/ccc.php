<?php
/**
 * ccc.php (02-01-2027, plant: "CCM jaisa ek CCC bana do — customer cost comparison"): our machine against the competitors', item by
 * item, each side with several options (own spec, qty, price in ₹ / $ / ¥, duty %), every change kept with its effect on the cost.
 * The rules are in lib/ccc.php. For the admin, or a management login given the page 'ccc'.
 * GET ?list=1                       → { ok, list: [heads], live: {rates, at, upd, …} | null }
 * GET ?id=ID                        → { ok, sheet, live }   a comparison on the live rate first takes the rate of now (its variance is logged)
 * GET ?fx=1[&force=1]               → { ok, live }
 * POST { action:'new', sheet }      → { ok, sheet, live }
 * POST { action:'ops', id, ops }    → { ok, sheet }         the changes, in order
 * POST { action:'copy', id, name }  → { ok, sheet }         a new comparison from this one (its log starts again)
 * POST { action:'del', id }         → { ok, list }          out of the list (the data stays in the store, marked)
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
if (PHP_SAPI !== 'cli' && ($me['role'] ?? '') !== 'admin' && !(($me['role'] ?? '') === 'management' && in_array('ccc', array_map('strval', (array)($me['pages'] ?? [])), true))) {
    auth_fail(403, 'Only the admin or a login with the page CCC · Customer cost comparison can open it.');
}
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/fxlive.php';
require_once __DIR__ . '/../lib/ccc.php';

$body = store_begin();
$who = (string)($me['user'] ?? 'admin');
$now = ems_now();
$out = function (array $x) { $j = json_encode(['ok' => true] + $x, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE); if ($j === false) store_fail(500, 'The answer could not be made'); echo $j; exit; };
$list = fn(array $d) => (function () use ($d) { $l = array_values(array_filter((array)($d['list'] ?? []), fn($x) => is_array($x) && empty($x['del']))); usort($l, fn($a, $b) => strcmp((string)($b['upd'] ?? ''), (string)($a['upd'] ?? ''))); return $l; })();
$view = function (array $s): array { $s['opts'] = ccc_cells_out($s['opts']); return $s; };
/** the head of a comparison into the list */
$index = function (array $s): void {
    $h = ccc_head($s);
    store_update('ccc', function (array $d) use ($h) {
        $l = array_values((array)($d['list'] ?? [])); foreach ($l as $i => $x) if (($x['id'] ?? '') === $h['id']) { $l[$i] = $h; $d['list'] = $l; return $d; }
        $l[] = $h; $d['list'] = $l; return $d;
    }, ['list' => []]);
};
$known = function (string $id) use ($list): bool { return $id !== '' && in_array($id, array_column($list(store_read('ccc', ['list' => []])), 'id'), true); };
/** one change of a comparison, under its lock; a wrong operation leaves it as it was */
$change = function (string $id, callable $fn) use ($known, $index): array {
    if (!$known($id)) store_fail(404, 'This comparison is not in the list any more');
    try { $s = store_update("ccc_$id", function (array $d) use ($fn) { if (empty($d['id'])) throw new DomainException('This comparison could not be read'); return $fn($d); }, []); }
    catch (InvalidArgumentException | DomainException $e) { store_fail(400, $e->getMessage()); }
    $index($s); return $s;
};
$create = function (callable $make) use ($list, $index): array {
    if (count($list(store_read('ccc', ['list' => []]))) >= CCC_LIST) store_fail(400, CCC_LIST . ' comparisons are kept: remove an old one first');
    $id = 's' . bin2hex(random_bytes(5));
    try { $s = store_update("ccc_$id", fn(array $d) => $make($id), []); } catch (InvalidArgumentException | DomainException $e) { store_fail(400, $e->getMessage()); }
    $index($s); return $s;
};

if ($body === null) {
    if (isset($_GET['fx'])) { $l = ccm_live_fx(!empty($_GET['force'])); $out(['live' => $l]); }
    if (isset($_GET['id'])) {
        $id = ccc_sheet_id($_GET['id']);
        if (!$known($id)) store_fail(404, 'This comparison is not in the list any more');
        $live = ccm_live_fx(); $s = store_read("ccc_$id", []);
        if (empty($s['id'])) store_fail(404, 'This comparison could not be read');
        if (!empty($s['fxLive']) && !empty($live['rates'])) {   // the live rate moved since the last time: the cost moves with it, and that is kept too
            $dif = false; foreach (['USD', 'CNY'] as $c) if (isset($live['rates'][$c]) && abs((float)$live['rates'][$c] - (float)($s['fx'][$c] ?? 0)) >= 0.00005) $dif = true;
            if ($dif) { $s = store_update("ccc_$id", fn(array $d) => empty($d['id']) || empty($d['fxLive']) ? $d : ccc_rates($d, $live['rates'], 'live rate', $now), []); $index($s); }
        }
        $out(['sheet' => $view($s), 'live' => $live]);
    }
    $out(['list' => $list(store_read('ccc', ['list' => []])), 'live' => ccm_live_fx()]);
}
$act = (string)($body['action'] ?? '');
if ($act === 'new') {
    $live = ccm_live_fx(); $in = is_array($body['sheet'] ?? null) ? $body['sheet'] : store_fail(400, 'comparison missing');
    $out(['sheet' => $view($create(fn(string $id) => ccc_new($in, $id, $who, $now, (array)($live['rates'] ?? [])))), 'live' => $live]);
}
if ($act === 'ops') {
    $ops = $body['ops'] ?? null; if (!is_array($ops) || !$ops || count($ops) > 3000) store_fail(400, 'changes missing');
    $out(['sheet' => $view($change(ccc_sheet_id($body['id'] ?? ''), fn(array $d) => ccc_apply($d, $ops, $who, $now)))]);
}
if ($act === 'copy') {
    $id = ccc_sheet_id($body['id'] ?? ''); if (!$known($id)) store_fail(404, 'This comparison is not in the list any more');
    $src = store_read("ccc_$id", []); if (empty($src['id'])) store_fail(404, 'This comparison could not be read');
    $name = ccc_t($body['name'] ?? '', 100) ?: mb_substr($src['name'] . ' (copy)', 0, 100);
    $out(['sheet' => $view($create(function (string $nid) use ($src, $name, $who, $now) {
        $s = ['id' => $nid, 'name' => $name, 'rev' => 1, 'at' => $now, 'by' => $who, 'upd' => $now, 'updBy' => $who, 'log' => []] + $src; unset($s['cut']);
        ccc_log($s, ['k' => 'head', 'f' => 'copy', 'a' => $src['name'], 'b' => $name], $who, $now);
        foreach (array_reverse($s['opts']) as $o) { $t = ccc_total($o, $s['fx']); if (abs($t) >= 0.00005) ccc_log($s, ['k' => 'opt+', 'v' => 'fill', 'o' => $o['o'], 's' => $o['s'], 'on' => ccc_opt_name($o, $s['opts']), 'a' => $src['name'], 'd' => round($t, 4), 't' => round($t, 4)], $who, $now); }
        return $s;
    }))]);
}
if ($act === 'del') {
    $id = ccc_sheet_id($body['id'] ?? '');
    $d = store_update('ccc', function (array $d) use ($id, $who, $now) { foreach ((array)($d['list'] ?? []) as $i => $x) if (($x['id'] ?? '') === $id) $d['list'][$i]['del'] = "$now $who"; return $d; }, ['list' => []]);
    $out(['list' => $list($d)]);
}
store_fail(400, 'Unknown action');
