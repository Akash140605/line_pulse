<?php
/**
 * model_master.php — the model master: company, model, target cycle time and the lines each model runs on.
 *
 * GET                       → { rows: [ {id, company, model, cycle, lines: [1,2], note, code, desc, segment, capacity, type, updatedAt} ], updatedAt }
 * POST (admin, JSON body, header X-EMS-Write: 1, only from the plant network)
 *   { "action": "save", "rows": [ … ] }   the whole master is replaced by these rows (after preview / edit on the screen)
 *
 *   { "action": "revise", "items": [ {company, model, code, cycle, desc, segment, capacity, type, color} ], "note", "file", "dry": true|false }
 *       09-12-2026: a revision (lib/mmaster.php) — new cycles from today on (the days before keep the old ones), cycle 0 =
 *       inactive from today; dry = only the preview of the changes. Revision number, date, old → new and variance are kept.
 *   "from": "today" (default) | "all" (every day, the past too) | "YYYY-MM-DD"
 *   { "action": "refrom", "rev": N, "from": "all" | "YYYY-MM-DD" | "today" }   move the start of a revision already made
 * GET ?rev=N → that revision with its changes (the plain GET gives the revisions without their change lists)
 * Kept in backend/data/model_master.json. The line databases are NOT touched: the targets of the lines are set
 * from the master on the screen (line_settings.php, locked targets marked "source: master").
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard();   // GET: any login; POST: admin only (lib/auth.php)
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/mmaster.php';

const MASTER_MAX_ROWS = 5000;

function master_text($v, int $max): string
{
    return mb_substr(trim(preg_replace('/[\x00-\x1F\x7F<>]/u', '', (string)$v) ?? ''), 0, $max);
}

/** One row checked and cleaned (throws with the row number on a problem). */
function master_row(array $r, int $i, string $now): array
{
    $model = master_text($r['model'] ?? '', 120);
    if ($model === '') throw new InvalidArgumentException("Row $i: model name is empty");
    $cycle = $r['cycle'] ?? null;
    if ($cycle === '' || $cycle === null) $cycle = null;
    elseif (!is_numeric($cycle) || (float)$cycle < 1 || (float)$cycle > 3600) throw new InvalidArgumentException("Row $i ($model): cycle time must be 1 – 3600 seconds");
    else $cycle = round((float)$cycle, 2);
    $lines = [];
    foreach ((array)($r['lines'] ?? []) as $l) {
        $n = filter_var($l, FILTER_VALIDATE_INT);
        if ($n !== false && $n >= 1 && $n <= 20) $lines[$n] = $n;
    }
    ksort($lines);
    $id = master_text($r['id'] ?? '', 40);
    if ($id === '' || !preg_match('/^[A-Za-z0-9_-]+$/', $id)) $id = 'm' . bin2hex(random_bytes(5));
    return ['id' => $id, 'company' => master_text($r['company'] ?? '', 120), 'model' => $model, 'cycle' => $cycle,
            'lines' => array_values($lines), 'note' => master_text($r['note'] ?? '', 200),
            // details of the model (material code, description, segment, capacity, glass / plastic)
            'code' => master_text($r['code'] ?? '', 60), 'desc' => master_text($r['desc'] ?? '', 200), 'segment' => master_text($r['segment'] ?? '', 40),
            'capacity' => master_text($r['capacity'] ?? '', 40), 'type' => master_text($r['type'] ?? '', 40),
            'updatedAt' => master_text($r['updatedAt'] ?? '', 25) ?: $now]
        + (array_key_exists('active', $r) ? ['active' => $r['active'] !== false] : []);
}
/** the history fields of a row are the server's own (never taken from the screen) */
// 09-12-2026: pcsHr = PCS/HR of the plant's Master Data (set by a revision, not typed on the screen)
// 10-12-2026: live = the names the line databases use for this model, linked by hand on the Live DB master page
const MASTER_KEEP = ['hist', 'inactiveFrom', 'prevCycle', 'rev', 'revFrom', 'color', 'pcsHr', 'live'];

$body = store_begin();
if ($body === null) {
    $d = store_read('model_master');
    if (isset($_GET['rev'])) {
        foreach ((array)($d['revs'] ?? []) as $r) if ((int)($r['rev'] ?? 0) === (int)$_GET['rev']) { store_send(json_encode(['rev' => $r], JSON_UNESCAPED_UNICODE)); exit; }
        store_fail(404, 'No such revision');
    }
    $revs = array_map(fn($r) => array_diff_key((array)$r, ['changes' => 1]), (array)($d['revs'] ?? []));
    store_send(json_encode(['rows' => array_values((array)($d['rows'] ?? [])), 'updatedAt' => $d['updatedAt'] ?? null, 'revs' => $revs, 'today' => substr(ems_now(), 0, 10)], JSON_UNESCAPED_UNICODE));
    exit;
}

try {
    $action = (string)($body['action'] ?? '');
    $who = (string)($me['user'] ?? 'admin');
    if ($action === 'revise') {
        $items = array_slice(array_values((array)($body['items'] ?? [])), 0, MASTER_MAX_ROWS);
        if (!$items) store_fail(400, 'The file has no rows');
        $now = ems_now(); $from = mm_from_of($body['from'] ?? 'today', substr($now, 0, 10));   // today: the days before keep their cycle · all: the past too
        if (!empty($body['dry'])) {
            $x = mm_revise(store_read('model_master'), $items, $from, $who, (string)($body['note'] ?? ''), (string)($body['file'] ?? ''), $now);
            echo json_encode(['ok' => true, 'dry' => true, 'rev' => $x['rev']], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $rec = null;
        $all = store_update('model_master', function (array $d) use ($items, $from, $who, $body, $now, &$rec) {
            $x = mm_revise($d, $items, $from, $who, (string)($body['note'] ?? ''), (string)($body['file'] ?? ''), $now);
            $rec = $x['rev'];
            return mm_with_rev($d, $x['rows'], $x['rev'], $now);
        });
        echo json_encode(['ok' => true, 'rows' => $all['rows'], 'updatedAt' => $all['updatedAt'], 'rev' => $rec], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($action === 'refrom') {
        $now = ems_now(); $from = mm_from_of($body['from'] ?? 'today', substr($now, 0, 10)); $n = 0;
        $all = store_update('model_master', function (array $d) use ($body, $from, $now, $who, &$n) {
            $x = mm_refrom($d, (int)($body['rev'] ?? 0), $from, $now, $who); $n = $x['n']; unset($x['n']); return $x;
        });
        echo json_encode(['ok' => true, 'rows' => $all['rows'], 'updatedAt' => $all['updatedAt'], 'changed' => $n, 'from' => $from], JSON_UNESCAPED_UNICODE);
        exit;
    }
    // 10-12-2026 (plant: "live DB ka master code aur hamara SAP code — naam ki gadbad solve karo"): a line database model
    // name linked by hand to a master row (its SAP code); the name is taken off any other row. {name, id} · {name, id: ''} = unlink
    if ($action === 'link') {
        if (($me['role'] ?? '') !== 'admin') store_fail(403, 'Only an admin links the models');
        $name = mb_substr(trim(preg_replace('/\s+/u', ' ', (string)($body['name'] ?? ''))), 0, 80);
        $nk = fn(string $x): string => preg_replace('/[^A-Z0-9]/', '', mb_strtoupper($x));
        $key = $nk($name); $id = (string)($body['id'] ?? '');
        if ($key === '') store_fail(400, 'Give the live DB model name');
        $now = ems_now(); $hit = null;
        $all = store_update('model_master', function (array $d) use ($key, $name, $id, $now, $nk, &$hit) {
            $rows = array_values((array)($d['rows'] ?? []));
            foreach ($rows as $i => $r) {
                $l = array_values(array_filter((array)($r['live'] ?? []), fn($x) => $nk((string)$x) !== $key));
                if ((string)($r['id'] ?? '') === $id && $id !== '') { $l[] = $name; $hit = $r; }
                if ($l !== (array)($r['live'] ?? [])) { if ($l) $rows[$i]['live'] = $l; else unset($rows[$i]['live']); $rows[$i]['updatedAt'] = $now; }
            }
            $d['rows'] = $rows; $d['updatedAt'] = $now;
            return $d;
        });
        if ($id !== '' && !$hit) store_fail(404, 'No such master row');
        echo json_encode(['ok' => true, 'rows' => $all['rows'], 'updatedAt' => $all['updatedAt']], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($action !== 'save') store_fail(400, 'Unknown action');
    $rows = (array)($body['rows'] ?? []);
    if (count($rows) > MASTER_MAX_ROWS) store_fail(400, 'Too many rows (at most ' . MASTER_MAX_ROWS . ')');
    $now = ems_now();
    $clean = []; $seen = [];
    foreach (array_values($rows) as $i => $r) {
        $c = master_row((array)$r, $i + 1, $now);
        $key = mb_strtoupper($c['company'] . '|' . preg_replace('/\s+/', '', $c['model']));
        if (isset($seen[$key])) throw new InvalidArgumentException('Row ' . ($i + 1) . " ({$c['model']}): the same company and model is in row {$seen[$key]}");
        $seen[$key] = $i + 1;
        $clean[] = $c;
    }
    // 09-12-2026: a change made on the screen is a revision too — a new cycle counts from today (the days before keep the
    // old one), a row switched off is inactive from today; the history of a row stays with it
    $all = store_update('model_master', function (array $d) use ($clean, $now, $who) {
        $old = []; foreach ((array)($d['rows'] ?? []) as $r) $old[(string)($r['id'] ?? '')] = $r;
        $rev = mm_next_rev($d); $from = substr($now, 0, 10); $changes = []; $cnt = ['cycle' => 0, 'inactive' => 0, 'reactivated' => 0, 'new' => 0, 'removed' => 0];
        $out = [];
        foreach ($clean as $c) {
            $o = $old[$c['id']] ?? null;
            foreach (MASTER_KEEP as $k) if ($o && array_key_exists($k, $o)) $c[$k] = $o[$k];
            $wasOff = $o && ($o['active'] ?? true) === false;
            $off = array_key_exists('active', $c) ? $c['active'] === false : $wasOff;
            if (!$o) { $c['hist'] = $c['cycle'] !== null ? [['rev' => $rev, 'from' => $from, 'cycle' => $c['cycle']]] : []; $c['rev'] = $rev; $c['revFrom'] = $from; $cnt['new']++;
                $changes[] = ['type' => 'new', 'company' => $c['company'], 'model' => $c['model'], 'code' => $c['code'], 'old' => null, 'new' => $c['cycle'], 'diff' => null, 'pct' => null]; }
            else {
                $oc = isset($o['cycle']) && $o['cycle'] !== null ? (float)$o['cycle'] : null;
                if ($oc !== $c['cycle'] && !($oc !== null && $c['cycle'] !== null && abs($oc - $c['cycle']) < 0.001)) {
                    $nc = $c['cycle']; $c['cycle'] = $oc; $c = mm_set_cycle($c, $nc, $from, $rev); $cnt['cycle']++;
                    $changes[] = ['type' => 'cycle', 'company' => $c['company'], 'model' => $c['model'], 'code' => $c['code'], 'old' => $oc, 'new' => $nc, 'diff' => $oc !== null && $nc !== null ? round($nc - $oc, 2) : null, 'pct' => $oc && $nc !== null ? round(($nc - $oc) / $oc * 100, 1) : null];
                }
                if ($off && !$wasOff) { $c = mm_set_off($c, $from, $rev); $cnt['inactive']++; $changes[] = ['type' => 'inactive', 'company' => $c['company'], 'model' => $c['model'], 'code' => $c['code'], 'old' => $oc, 'new' => 0, 'diff' => null, 'pct' => null]; }
                if (!$off && $wasOff) { unset($c['inactiveFrom']); $c = mm_hist_push($c, $c['cycle'], $from, $rev); $cnt['reactivated']++; $changes[] = ['type' => 'reactivated', 'company' => $c['company'], 'model' => $c['model'], 'code' => $c['code'], 'old' => null, 'new' => $c['cycle'], 'diff' => null, 'pct' => null]; }
            }
            $c['active'] = !$off;
            $out[] = $c;
        }
        $ids = array_flip(array_column($clean, 'id'));
        foreach ($old as $id => $o) if (!isset($ids[$id])) { $cnt['removed']++; $changes[] = ['type' => 'removed', 'company' => (string)($o['company'] ?? ''), 'model' => (string)($o['model'] ?? ''), 'code' => (string)($o['code'] ?? ''), 'old' => $o['cycle'] ?? null, 'new' => null, 'diff' => null, 'pct' => null]; }
        if (!$changes) return ['rows' => $out, 'updatedAt' => $now] + (isset($d['revs']) ? ['revs' => $d['revs']] : []);
        return mm_with_rev($d, $out, ['rev' => $rev, 'from' => $from, 'at' => $now, 'by' => $who, 'note' => 'Changed on the Model master screen', 'file' => '', 'counts' => $cnt, 'changes' => $changes], $now);
    });
    echo json_encode(['ok' => true, 'rows' => $all['rows'], 'updatedAt' => $all['updatedAt']], JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    store_fail(400, $e->getMessage());
} catch (Throwable $e) {
    store_fail(500, 'The master could not be saved');
}
