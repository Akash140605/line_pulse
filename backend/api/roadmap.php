<?php
/**
 * roadmap.php (11-12-2026, plant: "MES Assembly slide ka tab banao — kab se kab complete hua, admin mai edit, jo live hai
 * woh blink kare, jo bachi hai uska target / remark / kyun ruki hai, live ki date bhi dekh sake").
 * The MES roadmap (store 'mes_roadmap'): every point of the MES Assembly slide with its MEI / Dixon mark, status,
 * start / target / live dates, remark and the reason it is held. Admin only; nothing outside this store is written.
 *
 * GET                                  → { ok, doc: { title, plant, items: [...], log: [...] } }   (seeded from the slide once)
 * POST { action: 'save', item }        → add or change one point
 * POST { action: 'delete', id }        → remove one point
 * POST { action: 'meta', title, plant }
 * POST { action: 'actions', actions: [{id, action, target, owner, done, doneOn, remark}] }   the action items list (14-12-2026)
 * 14-12-2026: each point also has pstart (planned start) and pct (0 … 100) for the project tracker (Gantt) under the slide
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('admin');
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';

const RM_STATUS = ['live', 'wip', 'planned', 'hold', 'not'];
const RM_MARK = ['done', 'cons', 'not'];

/** the slide "MES -: Assembly" (C8 - PLANT), as given on 11-12-2026: [group, sub, MEI, Dixon] */
function rm_seed(): array
{
    $S = [
        ['1. Production', 'Target vs Actual', 'cons', 'done'], ['1. Production', 'Hourly Production', 'cons', 'done'], ['1. Production', 'Shift-wise Production', 'cons', 'done'],
        ['1. Production', 'Model-wise Production', 'cons', 'done'], ['1. Production', 'Line Efficiency %', 'cons', 'done'], ['1. Production', 'UPH / Throughput', 'cons', 'done'],
        ['1. Production', 'Schedule Adherence', 'not', 'done'],
        ['2. Line Performance', 'Takt vs Cycle Time', 'cons', 'cons'], ['2. Line Performance', 'Loss Minutes', 'cons', 'done'], ['2. Line Performance', 'Loss Minutes in RS', 'not', 'cons'], ['2. Line Performance', 'OLE', 'cons', 'done'],
        ['3. Quality', 'First Pass Yield (FPY) %', 'cons', 'done'], ['3. Quality', 'Rejection %', 'cons', 'done'], ['3. Quality', 'Rework %', 'cons', 'done'],
        ['3. Quality', 'Defect-wise Analysis', 'cons', 'cons'], ['3. Quality', 'RCA', 'not', 'cons'], ['3. Quality', 'COPQ', 'not', 'cons'],
        ['4. Testing & Traceability', 'Serial No. Traceability', 'cons', 'cons'], ['4. Testing & Traceability', 'Child Part Scan (Poka-yoke)', 'cons', 'cons'],
        ['4. Testing & Traceability', 'Function Test Result', 'cons', 'cons'], ['4. Testing & Traceability', 'HVIR / Safety Test', 'cons', 'cons'],
        ['4. Testing & Traceability', 'Leak / Performance Test', 'cons', 'cons'], ['4. Testing & Traceability', 'FPA / LPA Audit', 'not', 'cons'],
        ['5. Manpower', 'Units / Man-hour', 'cons', 'cons'], ['5. Manpower', 'Man / Station', 'cons', 'cons'], ['5. Manpower', 'Skill Compliance', 'cons', 'cons'],
        ['5. Manpower', 'Absenteeism', 'cons', 'cons'], ['5. Manpower', 'OT %', 'not', 'done'], ['5. Manpower', 'Labour Cost / Unit', 'cons', 'done'],
        ['6. Maintenance', 'Breakdown %', 'cons', 'done'], ['6. Maintenance', 'Breakdown Reasons', 'cons', 'done'], ['6. Maintenance', 'MTBF', 'cons', 'cons'],
        ['6. Maintenance', 'MTTR', 'cons', 'cons'], ['6. Maintenance', 'PM % / Overdue', 'not', 'cons'], ['6. Maintenance', 'Spare Part Stock', 'not', 'cons'],
        ['7. SAP / Compliance', 'Prod. Order Link', 'cons', 'cons'], ['7. SAP / Compliance', 'Scrap Posting', 'cons', 'cons'], ['7. SAP / Compliance', 'FG Transfer', 'cons', 'cons'],
    ];
    $items = [];
    foreach ($S as $i => [$g, $s, $mei, $dx]) {
        $items[] = ['id' => 'r' . str_pad((string)($i + 1), 3, '0', STR_PAD_LEFT), 'group' => $g, 'sub' => $s, 'mei' => $mei, 'dixon' => $dx,
            'status' => $dx === 'done' ? 'live' : ($dx === 'cons' ? 'planned' : 'not'), 'start' => '', 'target' => '', 'live' => '',
            'remark' => '', 'blocker' => '', 'owner' => '', 'order' => $i + 1, 'updatedAt' => '', 'updatedBy' => ''];
    }
    return ['title' => 'MES -: Assembly', 'subtitle' => 'The digital link between the production & the shop floor', 'plant' => 'C8 - PLANT', 'items' => $items, 'log' => []];
}

$clean = function ($v, int $n): string { return mb_substr(trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', (string)$v)), 0, $n); };
$date = function ($v): string { $v = trim((string)$v); return preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : ''; };

$body = store_begin();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$who = (string)($me['user'] ?? 'admin');

if ($body === null) {
    $doc = store_read('mes_roadmap');
    if (empty($doc['items'])) $doc = store_update('mes_roadmap', fn(array $d) => empty($d['items']) ? rm_seed() : $d);
    echo json_encode(['ok' => true, 'doc' => $doc], JSON_UNESCAPED_UNICODE); exit;
}

$act = (string)($body['action'] ?? '');
$now = ems_now();
if ($act === 'save') {
    $it = is_array($body['item'] ?? null) ? $body['item'] : store_fail(400, 'item missing');
    $sub = $clean($it['sub'] ?? '', 80); $group = $clean($it['group'] ?? '', 60);
    if ($sub === '' || $group === '') store_fail(400, 'Main and Sub are needed');
    $st = in_array($it['status'] ?? '', RM_STATUS, true) ? $it['status'] : 'planned';
    $new = [
        'group' => $group, 'sub' => $sub,
        'mei' => in_array($it['mei'] ?? '', RM_MARK, true) ? $it['mei'] : 'cons', 'dixon' => in_array($it['dixon'] ?? '', RM_MARK, true) ? $it['dixon'] : 'cons',
        'status' => $st, 'start' => $date($it['start'] ?? ''), 'target' => $date($it['target'] ?? ''), 'live' => $date($it['live'] ?? ''),
        // 14-12-2026 (project tracker): the planned start, and how much is done (0 … 100 %; live = 100)
        'pstart' => $date($it['pstart'] ?? ''), 'pct' => $st === 'live' ? 100 : max(0, min(100, (int)($it['pct'] ?? 0))),
        'remark' => $clean($it['remark'] ?? '', 500), 'blocker' => $clean($it['blocker'] ?? '', 500), 'owner' => $clean($it['owner'] ?? '', 60),
        'updatedAt' => $now, 'updatedBy' => $who,
    ];
    if ($st === 'live' && $new['dixon'] !== 'done') $new['dixon'] = 'done';   // live in Dixon = done
    $id = preg_match('/^[A-Za-z0-9_-]{1,20}$/', (string)($it['id'] ?? '')) ? (string)$it['id'] : '';
    $doc = store_update('mes_roadmap', function (array $d) use ($new, $id, $who, $now) {
        if (empty($d['items'])) $d = rm_seed();
        $d['log'] = $d['log'] ?? [];
        $found = false;
        foreach ($d['items'] as &$x) if ($id !== '' && $x['id'] === $id) {
            $chg = [];
            foreach (['status', 'pstart', 'start', 'target', 'live', 'pct', 'mei', 'dixon'] as $k) if ((string)($x[$k] ?? '') !== (string)$new[$k]) $chg[] = "$k: " . ($x[$k] ?? '') . ' → ' . $new[$k];
            $x = array_merge($x, $new); $found = true;
            if ($chg) array_unshift($d['log'], ['at' => $now, 'by' => $who, 'id' => $id, 'sub' => $new['sub'], 'what' => implode(' · ', $chg)]);
        }
        unset($x);
        if (!$found) {
            $n = 1; foreach ($d['items'] as $x) $n = max($n, (int)substr($x['id'], 1) + 1);
            $d['items'][] = array_merge($new, ['id' => 'r' . str_pad((string)$n, 3, '0', STR_PAD_LEFT), 'order' => count($d['items']) + 1]);
            array_unshift($d['log'], ['at' => $now, 'by' => $who, 'id' => '', 'sub' => $new['sub'], 'what' => 'added']);
        }
        $d['log'] = array_slice($d['log'] ?? [], 0, 300);
        return $d;
    });
    echo json_encode(['ok' => true, 'doc' => $doc], JSON_UNESCAPED_UNICODE); exit;
}
if ($act === 'delete') {
    $id = (string)($body['id'] ?? '');
    $doc = store_update('mes_roadmap', function (array $d) use ($id, $who, $now) {
        $d['log'] = $d['log'] ?? [];
        $gone = array_values(array_filter($d['items'] ?? [], fn($x) => $x['id'] === $id));
        $d['items'] = array_values(array_filter($d['items'] ?? [], fn($x) => $x['id'] !== $id));
        if ($gone) array_unshift($d['log'], ['at' => $now, 'by' => $who, 'id' => $id, 'sub' => $gone[0]['sub'], 'what' => 'removed']);
        return $d;
    });
    echo json_encode(['ok' => true, 'doc' => $doc], JSON_UNESCAPED_UNICODE); exit;
}
if ($act === 'actions') {   // 14-12-2026: the ACTION ITEMS under the tracker (what the plant has to share / decide, by when)
    $in = is_array($body['actions'] ?? null) ? array_slice($body['actions'], 0, 150) : store_fail(400, 'actions missing');
    $list = [];
    foreach ($in as $i => $x) {
        if (!is_array($x)) continue;
        $txt = $clean($x['action'] ?? '', 200);
        if ($txt === '') continue;
        $list[] = ['id' => preg_match('/^[A-Za-z0-9_-]{1,20}$/', (string)($x['id'] ?? '')) ? (string)$x['id'] : 'a' . substr(md5($txt . $i . microtime()), 0, 8),
            'action' => $txt, 'target' => $date($x['target'] ?? ''), 'owner' => $clean($x['owner'] ?? '', 60), 'done' => !empty($x['done']),
            'doneOn' => !empty($x['done']) ? ($date($x['doneOn'] ?? '') ?: substr($now, 0, 10)) : '', 'remark' => $clean($x['remark'] ?? '', 300)];
    }
    $doc = store_update('mes_roadmap', function (array $d) use ($list, $who, $now) {
        if (empty($d['items'])) $d = rm_seed();
        $d['actions'] = $list;
        $d['log'] = $d['log'] ?? [];
        array_unshift($d['log'], ['at' => $now, 'by' => $who, 'id' => '', 'sub' => 'Action items', 'what' => count($list) . ' action items saved']);
        $d['log'] = array_slice($d['log'], 0, 300);
        return $d;
    });
    echo json_encode(['ok' => true, 'doc' => $doc], JSON_UNESCAPED_UNICODE); exit;
}
if ($act === 'meta') {
    $doc = store_update('mes_roadmap', function (array $d) use ($body, $clean) {
        if (empty($d['items'])) $d = rm_seed();
        foreach (['title' => 60, 'subtitle' => 120, 'plant' => 30] as $k => $n) if (isset($body[$k])) $d[$k] = $clean($body[$k], $n);
        return $d;
    });
    echo json_encode(['ok' => true, 'doc' => $doc], JSON_UNESCAPED_UNICODE); exit;
}
store_fail(400, 'Unknown action');
