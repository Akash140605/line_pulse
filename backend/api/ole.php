<?php
/**
 * ole.php — what the OLE page needs that the scans cannot know, one entry per line, day and hour (09 … 20):
 *   stops    [{model, reason, min}]   PLANNED stoppage minutes (tea break, meeting, PM, no plan …), optionally the model
 *   losses   [{model, reason, min}]   UNPLANNED loss minutes (breakdown, material, power …) with the model; stops + losses ≤ the hour
 *   OLE: planned time = total − stops, actual time = planned time − losses, Availability = actual ÷ planned (frontend utils/ole.js)
 *   rejects  [{station, model, reason, qty, cat?, cause?, action?, dismantle?}]   rejected pieces: the quality station that caught them (LQC, FQC, leak test …), defect;
 *            cat = Production / Assy / Part / Process, cause / action = root cause and action, dismantle = pieces opened up (≤ qty)
 *   rework   [{station, model, reason, qty}]   reworked pieces, the same (they stay in the actual qty)
 *   note     free text
 * Every reason belongs to a responsible department and has an owner (admin list, data/ole_reasons.json); department and
 * owner are stored with each row when it is saved, so later changes of the list do not rewrite history. A loss row may
 * also name the part involved (part). The default unplanned-loss list is the plant's HPR list.
 * Morning entry: POST { action:'setup', date, line, mp, start, end, lunchStart, lunchEnd, breaks:[{name,start,end}] }
 *   (same logins as save; clear:true removes it) — that day's manpower and shift of the line; GET returns setup:
 *   { "date|line": {...} } of the period. The screens use it instead of the shift master for that line and day.
 *
 * GET  ?start=YYYY-MM-DD&end=YYYY-MM-DD      → { entries: { "YYYY-MM-DD|N|H": {...} }, reasons: {stop:[{reason,dept}], loss, reject, rework, station:[{reason: station name, dept: owner}]} }
 * POST { action:'save', entries:[{date, line, hour, stops, rejects, rework, note, noLoss?, noQ?, part?}] }   noLoss = the line checked the hour: no time lost;
 *      noQ = quality checked the hour, no defect (23-11-2026); part = 'loss' | 'quality' | 'both': the part of the hour written
 *      (kept only without loss rows; saved with noLossBy / noLossAt)
 *        admin, or a line login that the admin allowed to fill entries — only for its own lines
 * POST { action:'reasons', reasons:{stop, loss, reject, rework, station, quality} }   admin only (station list and quality targets
 *        optional: kept when not sent; station rows: see OLE_DEFAULT_STATIONS)
 * POST { action:'rca', items:[{date, line, kind, reason, cat (6M), rootCause, whys, action, preventive, owner, targetDate, closeDate, status, evidence:[{id}], capa:{…} }] }
 *      capa (24-11-2026, the paper CAPA form): equip, hall, problem, correction, whyQ[5], caTarget, caResp, paTarget, paResp, implemented, verifiedBy, verifyDate, verifyNote
 *        evidence = photos / files uploaded through files.php (20-11-2026)
 *        RCA of one loss (one reason of one kind on one line and day): admin, or a login of the responsible department
 * GET also returns rca: { "date|line|kind|reason": {...} } of the period,
 *     and days: { "date|line": {reason, note, by, at} } — whole-day planned stops (holiday, no plan, shutdown …)
 * POST { action:'verify', items:[{date, line, hour, status: ok|wrong|clear, note}] }   (07-12-2026) a second person checks the
 *        Quality entry of an hour: OK, or wrong with a note. Admin, or a login with the Quality verification page (qverify);
 *        not one's own entry (except the admin). GET answers verify:{"date|line|hour": {status, note, by, at, sig, state}}
 *        An item with fix:{rejects, rework} (status ok) corrects the hour's quality rows and verifies it at once: the rows
 *        are cleaned as on save, the loss part and the filler (updatedBy) stay, fixedBy / fixedAt are added; no rows → "No defects".
 * POST { action:'day', date, line, off:true|false, reason, note }   whole-day planned stop of one line on one day
 *        (same logins as save): that line-day is left out of OLE (no time, no OLE), so a closed day does not lower the month
 * POST { action:'kpi', date, line, osd, bom, otPlan, otUnplan, wo7, trc3, wip7, dismantle, note }   (19-11-2026) what the
 *        SAWM KPI report needs that Dixon MES cannot know — OS&D value, BOM value, OT man-hours, open work orders, TRC / WIP
 *        lying, dismantled pieces — one row per line and day (page "KPI entry"; all empty = removed). GET returns kpi: { "date|line": {...} }
 * Kept in backend/data — the line databases are not touched.
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
require_once __DIR__ . '/../lib/capa.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/ui.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/deptguess.php';

const OLE_KINDS = ['stop', 'loss', 'reject', 'rework'];
const OLE_QCATS = ['Production', 'Assy', 'Part', 'Process', 'Moulding', 'Kitting Store', 'Plastic Store', 'Sub Assy', 'Printing'];   // category of a rejection / rework row (20-11-2026)
/** KPI entry fields (SAWM KPI report) and their upper limit */
const OLE_KPI_FIELDS = ['osd' => 1e9, 'bom' => 1e6, 'otPlan' => 1e5, 'otUnplan' => 1e5, 'wo7' => 1e7, 'trc3' => 1e9, 'wip7' => 1e9, 'dismantle' => 1e5];
/** 22-12-2026 (plant: "performance loss ka bhi option do … performance loss wale reason bhrne ka option aaye"): the reasons of a
 *  performance loss (the line ran, but slower than the model's std) — a list of its own, edited with the others */
const OLE_DEFAULT_PERF = [
    ['reason' => 'Slow cycle time (below std)', 'dept' => 'Prod'], ['reason' => 'Manpower shortage', 'dept' => 'Prod'],
    ['reason' => 'New / untrained operator', 'dept' => 'Prod'], ['reason' => 'Line balancing issue', 'dept' => 'Engineering'],
    ['reason' => 'Minor stoppages (under 5 min)', 'dept' => 'Prod'], ['reason' => 'Material feeding delay', 'dept' => 'Kitting Store'],
    ['reason' => 'Model change ramp-up', 'dept' => 'Prod'], ['reason' => 'Quality check / on-line rework', 'dept' => 'Quality'],
    ['reason' => 'Tool / fixture / jig problem', 'dept' => 'Maint'], ['reason' => 'Conveyor speed low', 'dept' => 'Maint'],
    ['reason' => 'Process / method issue', 'dept' => 'Engineering'],
];
const OLE_DEFAULT_REASONS = [
    'stop' => [ // planned stoppage
        ['reason' => 'Tea break', 'dept' => 'Prod'], ['reason' => 'Meeting / training', 'dept' => 'Prod'],
        ['reason' => 'Planned maintenance (PM)', 'dept' => 'Maint'], ['reason' => 'Planned model changeover', 'dept' => 'Prod'],
        ['reason' => 'No production plan', 'dept' => 'PPC'], ['reason' => 'Trial / sample run', 'dept' => 'Engineering'],
        ['reason' => '5S / cleaning', 'dept' => 'Prod'], ['reason' => 'Other planned', 'dept' => 'Prod'],
    ],
    'loss' => [ // unplanned loss — the reasons of the plant's HPR (Oct-26), each with its department and owner
        ['reason' => 'Model Change', 'dept' => 'Prod', 'owner' => 'Ajay Kumar'],
        ['reason' => 'T-9 Model / Efficiency issue', 'dept' => 'Prod', 'owner' => 'Shatrughan'],
        ['reason' => 'Productivity Issue', 'dept' => 'Prod', 'owner' => 'Ajay Kumar'],
        ['reason' => 'Motor Shortage', 'dept' => 'Kitting Store', 'owner' => 'Arvind Pandey'],
        ['reason' => 'Control Table Shortage', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Pulsator Shortage', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Carton Box Shortage', 'dept' => 'Kitting Store', 'owner' => 'Neeraj Mishra'],
        ['reason' => 'Panel Shortage', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Pulsator Touching', 'dept' => 'Moulding QA', 'owner' => 'Shailesh Singh'],
        ['reason' => 'Drain Assy Leakage', 'dept' => 'Supplier', 'owner' => 'Vikas Pal'],
        ['reason' => 'Barcode / XML scan error', 'dept' => 'IT', 'owner' => 'Pradeep Kumar'],
        ['reason' => 'New model running for first time', 'dept' => 'Prod', 'owner' => 'Sachidanand'],
        ['reason' => 'Colour Variation', 'dept' => 'Moulding QA', 'owner' => 'Shailesh Singh'],
        ['reason' => 'Panel Cover Shortage', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Cascade Shortage', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Lift / Pick & Lift breakdown', 'dept' => 'Maint', 'owner' => 'Rajnikant'],
        ['reason' => 'Power Cord Issue', 'dept' => 'Supplier', 'owner' => 'Vikas Pal'],
        ['reason' => 'Tub Shortage', 'dept' => 'Moulding Store', 'owner' => 'Anjani Tiwari'],
        ['reason' => 'Angle NG', 'dept' => 'Prod', 'owner' => 'Ajay Kumar'],
        ['reason' => 'Break Plate Shortage', 'dept' => 'Kitting Store', 'owner' => 'Ganesh Chandra'],
        ['reason' => 'Back Cover Shortage', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Trial run (R&D)', 'dept' => 'R&D', 'owner' => 'Chandan Kumar'],
        ['reason' => 'Striping Machine not working', 'dept' => 'Maint', 'owner' => 'Rajnikant'],
        ['reason' => 'EPS Shortage', 'dept' => 'Kitting Store', 'owner' => 'Neeraj Mishra'],
        ['reason' => 'Wash Lid Shortage', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Leg Shortage', 'dept' => 'Moulding Store', 'owner' => 'Kundan Singh'],
        ['reason' => 'Overflow Pipe Leakage', 'dept' => 'Supplier', 'owner' => 'Kosh'],
        ['reason' => 'Wrong water selector assembly', 'dept' => 'Prod', 'owner' => 'Shatrughan'],
        ['reason' => 'Tub Scratch', 'dept' => 'Moulding Store', 'owner' => 'Ram Sewak'],
        ['reason' => 'Drain Assy Shortage', 'dept' => 'Outsourcing', 'owner' => 'Upendra Shukla'],
        ['reason' => 'No Break Issue', 'dept' => 'Supplier', 'owner' => 'Vikas Pal'],
        ['reason' => 'Glass Shortage', 'dept' => 'Sub Assy', 'owner' => 'Gaurav Chauhan'],
        ['reason' => 'Printing NG in Carton Box', 'dept' => 'Supplier', 'owner' => 'Krishna Packers'],
        ['reason' => 'Manpower Setting', 'dept' => 'Prod', 'owner' => 'Mukesh'],
        ['reason' => 'Bubble in Deco', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Drain Cap Leakage', 'dept' => 'Supplier', 'owner' => 'Kosh'],
        ['reason' => 'Jig / fixture broken', 'dept' => 'Prod', 'owner' => 'Sachidanand'],
        ['reason' => 'No Movement of FG', 'dept' => 'Logistics', 'owner' => 'Randhir Rai'],
        ['reason' => 'Knob Shortage', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Motor NG', 'dept' => 'Supplier', 'owner' => 'Vikas Pal'],
        ['reason' => 'Pulsator Cap Shortage', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Gun not working', 'dept' => 'Maint', 'owner' => 'Rajnikant'],
        ['reason' => 'Seal Bellow Leakage', 'dept' => 'Moulding Store', 'owner' => 'Ram Sewak'],
        ['reason' => 'Wrong Pulsator on line', 'dept' => 'Moulding Store', 'owner' => 'Harikesh Singh'],
        ['reason' => 'Pick & Turn not working', 'dept' => 'Maint', 'owner' => 'Rajnikant'],
        ['reason' => 'Rework', 'dept' => 'Prod', 'owner' => 'Shatrughan'],
        ['reason' => 'Panel Mouth Shortage', 'dept' => 'Moulding Store', 'owner' => 'Madan Yadav'],
        ['reason' => 'Thermocol Shortage', 'dept' => 'Kitting Store', 'owner' => 'Neeraj Mishra'],
        ['reason' => 'Wrong Carton Box', 'dept' => 'Kitting Store', 'owner' => 'Neeraj Mishra'],
        ['reason' => 'Server Issue', 'dept' => 'IT', 'owner' => 'Pradeep Kumar'],
        ['reason' => 'Other', 'dept' => 'Prod', 'owner' => 'Shatrughan'],
    ],
    'reject' => [ // washing machine defects
        ['reason' => 'Water leak', 'dept' => 'Prod'], ['reason' => 'Noise / vibration', 'dept' => 'Engineering'],
        ['reason' => 'Electrical safety fail (Hi-pot / earth)', 'dept' => 'Quality'], ['reason' => 'Functional fail', 'dept' => 'Quality'],
        ['reason' => 'Cosmetic damage', 'dept' => 'Quality'], ['reason' => 'Supplier part defect', 'dept' => 'Supplier'],
        ['reason' => 'Handling damage', 'dept' => 'Prod'], ['reason' => 'Wrong part', 'dept' => 'Kitting Store'],
        ['reason' => 'Missing part', 'dept' => 'Kitting Store'], ['reason' => 'Other', 'dept' => 'Quality'],
    ],
    'rework' => [
        ['reason' => 'Assembly mistake', 'dept' => 'Prod'], ['reason' => 'Leak repair', 'dept' => 'Prod'],
        ['reason' => 'Wiring / connector', 'dept' => 'Prod'], ['reason' => 'Fitment issue', 'dept' => 'Engineering'],
        ['reason' => 'Missing part', 'dept' => 'Kitting Store'], ['reason' => 'Test fail', 'dept' => 'Quality'],
        ['reason' => 'Cosmetic touch-up', 'dept' => 'Prod'], ['reason' => 'Other', 'dept' => 'Prod'],
    ],
];
/** Reasons of a whole-day planned stop (the line does not run that day: no OLE for it). */
const OLE_DAY_REASONS = ['Holiday / weekly off', 'No production plan', 'Planned maintenance shutdown', 'Stock taking / audit', 'Planned power shutdown', 'Model trial / line setting', 'Other'];

/**
 * Quality stations of a washing machine line where a piece is rejected or sent to rework — the admin sets them up:
 *   reason = station name, dept = owner, code = short name on screens (LQC, FQC …), type = inline | test | final | audit,
 *   rty = counts in RTY, active = offered in Loss entry, rework = pieces can be sent to rework there,
 *   lines = lines that have it ([] = every line), defects = its defects ([] = the whole rejection / rework list),
 *   aliases = its old names (entries saved under an old name count for it). The order of the list is the order on the line.
 */
const OLE_STATION_TYPES = ['inline', 'test', 'final', 'audit'];
// the six stages of the plant's SAWM KPI report (FTY & RTY sheet), in its order; the old default names stay as aliases
const OLE_DEFAULT_STATIONS = [
    ['reason' => 'HVIR', 'dept' => 'Quality', 'code' => 'HVIR', 'type' => 'test', 'aliases' => ['Hi-pot / electrical safety', 'HIPOT']],
    ['reason' => 'Leakage Inspection', 'dept' => 'Quality', 'code' => 'LEAK', 'type' => 'test', 'aliases' => ['Leak test']],
    ['reason' => 'Functional', 'dept' => 'Quality', 'code' => 'FUNC', 'type' => 'test', 'aliases' => ['Run / performance test', 'RUN']],
    ['reason' => 'Front Inspection', 'dept' => 'Quality', 'code' => 'FRONT', 'type' => 'inline', 'aliases' => ['LQC (line quality check)', 'LQC']],
    ['reason' => 'Pre-Final Inspection', 'dept' => 'Quality', 'code' => 'PREFINAL', 'type' => 'inline'],
    ['reason' => 'Final Inspection', 'dept' => 'Quality', 'code' => 'FINAL', 'type' => 'final', 'aliases' => ['FQC (final quality check)', 'FQC']],
];
/** FPY / RTY targets (%), the admin's. */
// 17-12-2026 (Quality, mail "Target for Quality stages"): a target per stage — HVIR 99.5, Leakage 98, Functional 97,
// Front inspection 99, Pre final 99, Final 99 — and RTY = the product of the six stage targets (≈ 91.78 %)
const OLE_STAGE_TARGETS = [99.5, 98.0, 97.0, 99.0, 99.0, 99.0];
const OLE_DEFAULT_QUALITY = ['fpyTarget' => 96.7, 'rtyTarget' => 91.78, 'stageTargets' => OLE_STAGE_TARGETS];

function ole_txt($v, int $max): string { return mb_substr(trim(strip_tags((string)$v)), 0, $max); }

/** The reason lists (admin's, or the default). */
function ole_reasons(): array
{
    $r = store_read('ole_reasons', []);
    $out = [];
    foreach (OLE_KINDS as $k) $out[$k] = !empty($r[$k]) && is_array($r[$k]) ? array_values($r[$k]) : OLE_DEFAULT_REASONS[$k];
    $st = !empty($r['station']) && is_array($r['station']) ? array_values($r['station']) : OLE_DEFAULT_STATIONS;
    $out['station'] = array_values(array_filter(array_map(fn($x) => ole_clean_station((array)$x), $st)));
    $out['quality'] = ole_clean_quality((array)($r['quality'] ?? []));
    $out['perf'] = !empty($r['perf']) && is_array($r['perf']) ? array_values($r['perf']) : OLE_DEFAULT_PERF;   // 22-12-2026
    return $out;
}

/** One quality station, cleaned (null without a name). Old rows with only reason / dept get the defaults. */
function ole_clean_station(array $r): ?array
{
    $name = ole_txt($r['reason'] ?? '', 60);
    if ($name === '') return null;
    $type = in_array($r['type'] ?? '', OLE_STATION_TYPES, true) ? $r['type'] : 'inline';
    $flag = fn(string $k, bool $def) => array_key_exists($k, $r) ? !empty($r[$k]) && $r[$k] !== 'false' : $def;
    $lines = [];
    foreach ((array)($r['lines'] ?? []) as $l) { $n = filter_var($l, FILTER_VALIDATE_INT); if ($n !== false && $n >= 1 && $n <= 20) $lines[$n] = $n; }
    ksort($lines);
    $texts = function ($list, int $max) use ($name) { $o = []; foreach ((array)$list as $t) { $t = ole_txt($t, 60); if ($t !== '' && strcasecmp($t, $name) !== 0) $o[strtolower($t)] ??= $t; if (count($o) >= $max) break; } return array_values($o); };
    $dept = ole_txt($r['dept'] ?? '', 40);
    return ['reason' => $name, 'dept' => $dept !== '' ? $dept : 'Not set', 'code' => ole_txt($r['code'] ?? '', 12), 'type' => $type,
        'rty' => $flag('rty', true), 'active' => $flag('active', true), 'rework' => $flag('rework', true),
        'lines' => array_values($lines), 'defects' => $texts($r['defects'] ?? [], 80), 'aliases' => $texts($r['aliases'] ?? [], 10)];
}

/** FPY / RTY targets: 50 … 100 %. */
function ole_clean_quality(array $q): array
{
    $out = OLE_DEFAULT_QUALITY;
    if (isset($q['fpyTarget']) && is_numeric($q['fpyTarget'])) $out['fpyTarget'] = round(max(50, min(100, (float)$q['fpyTarget'])), 2);
    $st = isset($q['stageTargets']) && is_array($q['stageTargets']) ? array_values($q['stageTargets']) : [];
    foreach (OLE_STAGE_TARGETS as $i => $v) $out['stageTargets'][$i] = isset($st[$i]) && is_numeric($st[$i]) ? round(max(50, min(100, (float)$st[$i])), 2) : $v;
    // RTY target = Π stage targets (the mail: "RTY will produce all stages of FPY")
    $p = 1.0; foreach ($out['stageTargets'] as $v) $p *= $v / 100;
    $out['rtyTarget'] = round($p * 100, 2);
    return $out;
}

/** Cleans the admin's reason lists: 1–40 rows each, reason and department text, no duplicate reason. */
function ole_clean_reasons(array $in): array
{
    $out = [];
    foreach (OLE_KINDS as $k) {
        $seen = []; $rows = [];
        foreach ((array)($in[$k] ?? []) as $r) {
            $reason = ole_txt($r['reason'] ?? '', 60); $dept = ole_txt($r['dept'] ?? '', 40); $owner = ole_txt($r['owner'] ?? '', 60);
            if ($reason === '' || isset($seen[strtolower($reason)])) continue;
            $seen[strtolower($reason)] = true;
            $rows[] = ['reason' => $reason, 'dept' => $dept !== '' ? $dept : 'Not set', 'owner' => $owner];
            if (count($rows) >= 80) break;
        }
        if (!$rows) throw new InvalidArgumentException("The $k list needs at least one reason");
        $out[$k] = $rows;
    }
    // quality stations: older screens do not send them (kept); up to 30, no duplicate name; an old name of a station
    // cannot be another station's name
    if (!isset($in['station'])) $out['station'] = ole_reasons()['station'];
    else {
        $seen = []; $rows = [];
        foreach ((array)$in['station'] as $r) {
            $c = ole_clean_station((array)$r);
            if (!$c || isset($seen[strtolower($c['reason'])])) continue;
            $seen[strtolower($c['reason'])] = true; $rows[] = $c;
            if (count($rows) >= 30) break;
        }
        if (!$rows) throw new InvalidArgumentException('The quality station list needs at least one station');
        foreach ($rows as &$c) $c['aliases'] = array_values(array_filter($c['aliases'], fn($a) => !isset($seen[strtolower($a)])));
        unset($c);
        $out['station'] = $rows;
    }
    $out['quality'] = isset($in['quality']) ? ole_clean_quality((array)$in['quality']) : ole_reasons()['quality'];
    // 22-12-2026: performance-loss reasons — kept as they are when an older screen does not send them
    if (!isset($in['perf'])) $out['perf'] = ole_reasons()['perf'];
    else {
        $seen = []; $rows = [];
        foreach ((array)$in['perf'] as $r) {
            $reason = ole_txt($r['reason'] ?? '', 60); $dept = ole_txt($r['dept'] ?? '', 40); $owner = ole_txt($r['owner'] ?? '', 60);
            if ($reason === '' || isset($seen[strtolower($reason)])) continue;
            $seen[strtolower($reason)] = true;
            $rows[] = ['reason' => $reason, 'dept' => $dept !== '' ? $dept : 'Not set', 'owner' => $owner];
            if (count($rows) >= 80) break;
        }
        $out['perf'] = $rows ?: OLE_DEFAULT_PERF;
    }
    return $out;
}

/** A whole-day planned stop, cleaned: date, line, off, a reason of the list, note. */
function ole_clean_day(array $b): array
{
    $d = (string)($b['date'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) || !checkdate((int)substr($d, 5, 2), (int)substr($d, 8, 2), (int)substr($d, 0, 4))) throw new InvalidArgumentException('date must be YYYY-MM-DD');
    $line = filter_var($b['line'] ?? null, FILTER_VALIDATE_INT);
    if ($line === false || $line < 1 || $line > 20) throw new InvalidArgumentException('line must be a line number');
    $off = !empty($b['off']);
    $reason = ole_txt($b['reason'] ?? '', 60);
    $known = null;
    foreach (OLE_DAY_REASONS as $r) if (strcasecmp($r, $reason) === 0) $known = $r;
    if ($off && $known === null) throw new InvalidArgumentException('Choose the reason of the whole-day stop');
    return ['date' => $d, 'line' => (int)$line, 'off' => $off, 'reason' => $known ?? '', 'note' => ole_txt($b['note'] ?? '', 200)];
}

/**
 * Morning entry of one line and day, cleaned: manpower and that day's shift (start, lunch, tea breaks, close) as 'HH:MM'.
 * Lunch and breaks must lie inside the shift; up to 6 breaks. Throws InvalidArgumentException on bad input.
 */
function ole_clean_setup(array $b): array
{
    $d = (string)($b['date'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) || !checkdate((int)substr($d, 5, 2), (int)substr($d, 8, 2), (int)substr($d, 0, 4))) throw new InvalidArgumentException('date must be YYYY-MM-DD');
    $line = filter_var($b['line'] ?? null, FILTER_VALIDATE_INT);
    if ($line === false || $line < 1 || $line > 20) throw new InvalidArgumentException('line must be a line number');
    $min = function ($t, string $what): int {
        if (!preg_match('/^([01]?\d|2[0-3]):([0-5]\d)$/', trim((string)$t), $m)) throw new InvalidArgumentException("$what must be a time HH:MM");
        return (int)$m[1] * 60 + (int)$m[2];
    };
    $hm = fn(int $m): string => sprintf('%02d:%02d', intdiv($m, 60), $m % 60);
    $st = $min($b['start'] ?? '', 'Start time'); $en = $min($b['end'] ?? '', 'Close time');
    if ($en <= $st) throw new InvalidArgumentException('Close time must be after the start time');
    $out = ['date' => $d, 'line' => (int)$line, 'start' => $hm($st), 'end' => $hm($en), 'lunchStart' => '', 'lunchEnd' => '', 'breaks' => []];
    if (trim((string)($b['lunchStart'] ?? '')) !== '' || trim((string)($b['lunchEnd'] ?? '')) !== '') {
        $ls = $min($b['lunchStart'] ?? '', 'Lunch start'); $le = $min($b['lunchEnd'] ?? '', 'Lunch end');
        if ($le <= $ls || $ls <= $st || $le >= $en) throw new InvalidArgumentException('Lunch must be inside the shift and end after it starts');
        $out['lunchStart'] = $hm($ls); $out['lunchEnd'] = $hm($le);
    }
    foreach (array_slice((array)($b['breaks'] ?? []), 0, 6) as $i => $x) {
        $x = (array)$x;
        if (trim((string)($x['start'] ?? '')) === '' && trim((string)($x['end'] ?? '')) === '') continue;
        $a = $min($x['start'] ?? '', 'Break start'); $z = $min($x['end'] ?? '', 'Break end');
        if ($z <= $a || $a < $st || $z > $en) throw new InvalidArgumentException('A tea break must be inside the shift and end after it starts');
        $out['breaks'][] = ['name' => ole_txt($x['name'] ?? '', 30) ?: 'Tea break', 'start' => $hm($a), 'end' => $hm($z)];
    }
    usort($out['breaks'], fn($p, $q) => strcmp($p['start'], $q['start']));
    $mp = $b['mp'] ?? null;
    if ($mp === null || $mp === '') $out['mp'] = null;
    else {
        $n = filter_var($mp, FILTER_VALIDATE_INT);
        if ($n === false || $n < 0 || $n > 1000) throw new InvalidArgumentException('Manpower must be a whole number 0–1000');
        $out['mp'] = $n;
    }
    // manpower at the close of the day too (the morning one is 'mp')
    $mc = $b['mpClose'] ?? null;
    if ($mc === null || $mc === '') $out['mpClose'] = null;
    else {
        $n = filter_var($mc, FILTER_VALIDATE_INT);
        if ($n === false || $n < 0 || $n > 1000) throw new InvalidArgumentException('Manpower at close must be a whole number 0–1000');
        $out['mpClose'] = $n;
    }
    $out['note'] = ole_txt($b['note'] ?? '', 200);
    return $out;
}

/** RCA evidence: [{id}] → [{id, name, type, size}] of files uploaded for an RCA (files.php), at most 10, unknown ids dropped */
function ole_evidence(array $list, array $files): array
{
    $types = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif', 'pdf' => 'application/pdf'];
    $out = [];
    foreach ($list as $x) {
        $id = is_array($x) ? (string)($x['id'] ?? '') : (string)$x;
        $f = $files[$id] ?? null;
        if (!preg_match('/^[a-f0-9]{24}$/', $id) || !$f || ($f['for'] ?? '') !== 'rca' || isset($out[$id])) continue;
        $ext = (string)($f['ext'] ?? '');
        $out[$id] = ['id' => $id, 'name' => (string)($f['name'] ?? "file.$ext"), 'type' => $types[$ext] ?? 'file', 'size' => (int)($f['size'] ?? 0)];
        // 01-12-2026: a photo of the Daily CAPA is marked before (the defect) or after (the correction)
        if (is_array($x) && in_array($x['tag'] ?? '', ['before', 'after'], true)) $out[$id]['tag'] = $x['tag'];
        if (count($out) >= 10) break;
    }
    return array_values($out);
}

/** One entry, cleaned (rows with 0 are dropped, departments looked up). Throws InvalidArgumentException on bad input. */
function ole_clean(array $e, array $reasons): array
{
    $d = (string)($e['date'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) || !checkdate((int)substr($d, 5, 2), (int)substr($d, 8, 2), (int)substr($d, 0, 4))) throw new InvalidArgumentException('date must be YYYY-MM-DD');
    $line = filter_var($e['line'] ?? null, FILTER_VALIDATE_INT);
    if ($line === false || $line < 1 || $line > 20) throw new InvalidArgumentException('line must be a line number');
    $hour = filter_var($e['hour'] ?? null, FILTER_VALIDATE_INT);
    if ($hour === false || $hour < 0 || $hour > 23) throw new InvalidArgumentException('hour must be 0–23');
    $stations = [];
    foreach (($reasons['station'] ?? []) as $r) {
        $stations[strtolower((string)$r['reason'])] = (string)$r['reason'];
        foreach ((array)($r['aliases'] ?? []) as $a) $stations[strtolower((string)$a)] ??= (string)$r['reason'];   // an old name → the station now
    }
    $rows = function (string $field, string $kind, string $numKey, int $max) use ($e, $reasons, $stations) {
        $deptAll = []; $perfDept = [];
        foreach ($reasons[$kind] as $r) $deptAll[strtolower($r['reason'])] = [$r['reason'], $r['dept'], (string)($r['owner'] ?? '')];
        foreach (($reasons['perf'] ?? []) as $r) $perfDept[strtolower($r['reason'])] = [$r['reason'], $r['dept'], (string)($r['owner'] ?? '')];
        $out = [];
        foreach ((array)($e[$field] ?? []) as $r) {
            $r = (array)$r;
            // 22-12-2026: a performance-loss row (losses only) takes its reason from the performance list
            $perf = $field === 'losses' && ($r['type'] ?? '') === 'perf';
            $dept = $perf ? $perfDept : $deptAll;
            $v = $r[$numKey] ?? null;
            if ($v === null || $v === '' || (string)$v === '0') continue;
            $n = filter_var($v, FILTER_VALIDATE_INT);
            if ($n === false || $n < 1 || $n > $max) throw new InvalidArgumentException("$field: $numKey must be a whole number 1–$max");
            $reason = ole_txt($r['reason'] ?? '', 60);
            $manual = false;
            if (isset($dept[strtolower($reason)])) {
                [$reason, $dp, $own] = $dept[strtolower($reason)];
                // 07-12-2026: the department chosen on the row (Loss / Quality entry dropdown) wins over the master's
                $given = ole_txt($r['dept'] ?? '', 40); if ($given !== '') $dp = $given;
            } elseif ($reason === '') [$reason, $dp, $own] = ['Not given', 'Not set', ''];
            else {   // a reason typed on the entry page is kept as written, with the department chosen there
                $dp = ole_txt($r['dept'] ?? '', 40); $dp = $dp !== '' ? $dp : 'Not set'; $own = ''; $manual = true;
            }
            if (dept_none((string)$dp)) $dp = dept_guess($reason, ole_txt($r['cat'] ?? '', 40));   // 28-12-2026: never "Not set"
            $row = ['model' => ole_txt($r['model'] ?? '', 80), 'reason' => $reason, 'dept' => $dp, $numKey => $n];
            if ($perf) $row['type'] = 'perf';
            if ($manual) $row['manual'] = true;
            if ($own !== '') $row['owner'] = $own;                                    // owner of the reason (HPR "Owner")
            $part = ole_txt($r['part'] ?? '', 60);
            if ($part !== '') $row['part'] = $part;                                   // part involved (HPR "Parts Involved")
            if ($numKey === 'qty') {   // rejection / rework: the quality station (the list's spelling, or the text as given)
                $st = ole_txt($r['station'] ?? '', 60);
                $row = ['station' => $stations[strtolower($st)] ?? $st] + $row;
                // 20-11-2026: category (Production / Assy / Part / Process), root cause, action, pieces dismantled
                $cat = ole_txt($r['cat'] ?? '', 20);
                foreach (OLE_QCATS as $c) if (strcasecmp($c, $cat) === 0) { $row['cat'] = $c; break; }
                $cause = ole_txt($r['cause'] ?? '', 200); if ($cause !== '') $row['cause'] = $cause;
                $act = ole_txt($r['action'] ?? '', 200); if ($act !== '') $row['action'] = $act;
                $ofb = ole_txt($r['opfb'] ?? '', 200); if ($ofb !== '') $row['opfb'] = $ofb;          // 29-12-2026: Operator feedback
                $brand = ole_txt($r['brand'] ?? '', 40); if ($brand !== '') $row['brand'] = $brand;   // 28-11-2026: the brand of the row (as the plant's rework sheet)
                $dm = $r['dismantle'] ?? null;
                if ($dm !== null && $dm !== '' && $dm !== false && (string)$dm !== '0') {
                    $dn = filter_var($dm, FILTER_VALIDATE_INT);
                    if ($dn === false || $dn < 0 || $dn > $n) throw new InvalidArgumentException("$field: dismantled qty must be a whole number 0–$n");
                    if ($dn > 0) $row['dismantle'] = $dn;
                }
            }
            $out[] = $row;
            if (count($out) > 20) throw new InvalidArgumentException("$field: at most 20 rows in one hour");
        }
        return $out;
    };
    $stops = $rows('stops', 'stop', 'min', 60);
    $losses = $rows('losses', 'loss', 'min', 60);
    if (array_sum(array_column($stops, 'min')) > 60) throw new InvalidArgumentException('Planned stoppage of one hour cannot be more than 60 minutes');
    if (array_sum(array_column($stops, 'min')) + array_sum(array_column($losses, 'min')) > 60) throw new InvalidArgumentException('Planned stoppage + unplanned loss of one hour cannot be more than 60 minutes');
    $rejects = $rows('rejects', 'reject', 'qty', 100000); $rework = $rows('rework', 'rework', 'qty', 100000);
    $out = ['date' => $d, 'line' => (int)$line, 'hour' => (int)$hour, 'stops' => $stops, 'losses' => $losses,
            'rejects' => $rejects, 'rework' => $rework,
            'note' => ole_txt($e['note'] ?? '', 300)];
    // 20-11-2026: "No loss" saved by the line — the hour is checked and lost no time (only when no loss row is written)
    if (!empty($e['noLoss']) && filter_var($e['noLoss'], FILTER_VALIDATE_BOOLEAN) && !$stops && !$losses) $out['noLoss'] = true;
    // 23-11-2026: "No defects" saved by the quality page — the hour was checked, no rejection / rework found
    if (!empty($e['noQ']) && filter_var($e['noQ'], FILTER_VALIDATE_BOOLEAN) && !$rejects && !$rework) $out['noQ'] = true;
    return $out;
}

/** 30-11-2026: one row of the day's assembly plan (line, customer, segment, model code, model, backlog + fresh = plan). */
function ole_plan_row($r): ?array
{
    if (!is_array($r)) return null;
    $ln = (int)($r['line'] ?? 0);
    if ($ln < 1 || $ln > 20) throw new InvalidArgumentException('Every plan row needs its line (1 to 20)');
    $num = function ($v, string $what): int {
        if ($v === null || $v === '') return 0;
        if (!is_numeric($v) || (float)$v < 0 || (float)$v > 100000) throw new InvalidArgumentException("$what must be a number from 0 to 100000");
        return (int)round((float)$v);
    };
    $model = ole_txt($r['model'] ?? '', 80);
    if ($model === '') throw new InvalidArgumentException('Every plan row needs its model');
    $backlog = $num($r['backlog'] ?? 0, 'Backlog'); $fresh = $num($r['fresh'] ?? 0, 'Fresh');
    $plan = ($r['plan'] ?? '') === '' || ($r['plan'] ?? null) === null ? $backlog + $fresh : $num($r['plan'], 'Plan');
    return ['line' => $ln, 'customer' => ole_txt($r['customer'] ?? '', 40), 'segment' => ole_txt($r['segment'] ?? '', 20),
            'code' => ole_txt($r['code'] ?? '', 40), 'model' => $model, 'backlog' => $backlog, 'fresh' => $fresh, 'plan' => $plan];
}

/** 30-11-2026: the one cost rate of the Loss in ₹ dashboard that is not in the HPR set-up: ₹ per reworked piece (55 unless set). */
const OLE_DEFAULT_REWORK_RS = 55.0;
const OLE_FREEZE_MP = ['1' => 102, '2' => 104, '3' => 98, '4' => 96];   // 09-12-2026: plant's standard manpower
function ole_cost_clean($in): array
{
    $in = is_array($in) ? $in : [];
    $v = isset($in['rework']) && is_numeric($in['rework']) ? round(max(0, min(1000000, (float)$in['rework'])), 2) : OLE_DEFAULT_REWORK_RS;
    // 01-12-2026 (plant): frozen manpower — one fixed head count per line used for the loss / UPPH figures instead of the
    // Morning entry, until the admin switches the freeze off (standard: L1 102 · L2 104 · L3 98 · L4 96, 09-12-2026)
    $mp = OLE_FREEZE_MP;
    foreach ((array)($in['mp'] ?? []) as $l => $n) if ((int)$l >= 1 && (int)$l <= 20 && is_numeric($n) && (int)$n >= 1 && (int)$n <= 1000) $mp[(string)(int)$l] = (int)$n;
    ksort($mp);
    // 09-12-2026 (plant: "calculation standard se kar do"): on unless the admin switches it off — every loss / UPPH figure
    // uses the standard manpower; switched off, the Morning entry's manpower of each day
    // 26-12-2026 (plant: "actual manpower sab jagah"): OFF unless the admin switches it on — every loss / UPPH figure uses
    // the manpower of the Morning entry of each line and day (a day without one: the standard head count below)
    return ['rework' => $v, 'freeze' => array_key_exists('freeze', $in) ? !empty($in['freeze']) : false, 'mp' => $mp];
}

$body = store_begin();
if ($body === null && isset($_GET['plan'])) {   // 30-11-2026: the assembly plan of one day — admin and management (read)
    $d = (string)$_GET['plan'];
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d)) store_fail(400, 'plan must be YYYY-MM-DD');
    $isAdm = $me && in_array(($me['role'] ?? ''), ['admin', 'management', 'tv'], true);   // 30-11-2026: management sees the plan box too (entry stays with the admin); 11-12-2026: the TV login too (read only)
    $p = $isAdm ? (store_read('ole_plan', ['plans' => []])['plans'][$d] ?? null) : null;
    store_send(json_encode(['plan' => $p], JSON_UNESCAPED_UNICODE));
    exit;
}
if ($body === null && isset($_GET['cost'])) {   // 30-11-2026: the rework rate — money figures: admin and management only
    $ok = $me && in_array(($me['role'] ?? ''), ['admin', 'management'], true);
    $c = $ok ? store_read('ole_cost', []) : null;
    store_send(json_encode(['cost' => $ok ? ole_cost_clean($c) + ['by' => (string)($c['by'] ?? ''), 'at' => (string)($c['at'] ?? '')] : null], JSON_UNESCAPED_UNICODE));
    exit;
}
if ($body === null) {
    $ymd = '/^\d{4}-\d{2}-\d{2}$/';
    $start = $_GET['start'] ?? '0000-01-01'; $end = $_GET['end'] ?? '9999-12-31';
    if (!preg_match($ymd, $start) || !preg_match($ymd, $end)) store_fail(400, 'start and end must be YYYY-MM-DD');
    $all = store_read('ole_hourly', ['entries' => []]);
    // 05-12-2026: a model name written that is not the MES model ("1005 NNNHS") shows as the MES model the admin mapped
    // (KPI setup → Model mapping); the saved rows are not changed (lib/kpi.php)
    require_once __DIR__ . '/../lib/kpi.php';
    $aliasIx = kpi_alias_index(kpi_alias_clean(store_read('kpi_setup', [])['alias'] ?? []));
    $out = [];
    foreach (($all['entries'] ?? []) as $k => $e) {
        if (($e['date'] ?? '') < $start || ($e['date'] ?? '') > $end) continue;
        if (!auth_line_ok((int)($e['line'] ?? 0))) continue;                     // a line login sees only its lines
        $out[$k] = kpi_alias_entry($e, $aliasIx);
    }
    $rca = [];
    foreach ((store_read('ole_rca', ['items' => []])['items'] ?? []) as $k => $r) {
        if (($r['date'] ?? '') < $start || ($r['date'] ?? '') > $end || !auth_line_ok((int)($r['line'] ?? 0))) continue;
        $rca[$k] = $r;
    }
    $days = [];
    foreach ((store_read('ole_days', ['days' => []])['days'] ?? []) as $k => $r) {
        if (($r['date'] ?? '') < $start || ($r['date'] ?? '') > $end || !auth_line_ok((int)($r['line'] ?? 0))) continue;
        $days[$k] = $r;
    }
    $setup = [];
    foreach ((store_read('ole_setup', ['setups' => []])['setups'] ?? []) as $k => $r) {
        if (($r['date'] ?? '') < $start || ($r['date'] ?? '') > $end || !auth_line_ok((int)($r['line'] ?? 0))) continue;
        $setup[$k] = $r;
    }
    $kpi = [];
    foreach ((store_read('ole_kpi', ['rows' => []])['rows'] ?? []) as $k => $r) {
        if (($r['date'] ?? '') < $start || ($r['date'] ?? '') > $end || !auth_line_ok((int)($r['line'] ?? 0))) continue;
        $kpi[$k] = $r;
    }
    // 07-12-2026: verification of the Quality entry, with its state against the entry as it is now
    require_once __DIR__ . '/../lib/oleverify.php';
    $ver = [];
    foreach ((store_read('ole_verify', ['items' => []])['items'] ?? []) as $k => $r) {
        if (($r['date'] ?? '') < $start || ($r['date'] ?? '') > $end || !auth_line_ok((int)($r['line'] ?? 0))) continue;
        $ver[$k] = $r + ['state' => ov_state($r, $all['entries'][$k] ?? null)];
    }
    store_send(json_encode(['entries' => (object)$out, 'reasons' => ole_reasons(), 'rca' => (object)$rca, 'days' => (object)$days, 'dayReasons' => OLE_DAY_REASONS, 'setup' => (object)$setup, 'kpi' => (object)$kpi, 'verify' => (object)$ver], JSON_UNESCAPED_UNICODE));
    exit;
}

$isAdmin = $me && ($me['role'] ?? '') === 'admin';
try {
    $action = (string)($body['action'] ?? '');
    if ($action === 'plan') {   // 30-11-2026: the day's assembly plan (admin): rows replace that day's plan; clear removes it
        // 08-12-2026 (plant): the traceability supervisor (a management login with the page "Supervisor desk") updates the plan too,
        // only the rows of its own lines
        $pOwn = $isAdmin ? [] : array_values(array_map('strval', (array)($me['pages'] ?? [])));
        $planSup = !$isAdmin && $me && ($me['role'] ?? '') === 'management' && (in_array('trsup', $pOwn, true) || in_array('asmplan', $pOwn, true));   // 09-12-2026: or the page Assembly plan
        if (!$isAdmin && !$planSup) store_fail(403, 'Only the admin or a login with the page Assembly plan (or Supervisor desk) can enter the assembly plan.');
        $date = (string)($body['date'] ?? '');
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) store_fail(400, 'date is needed');
        $in = $body['rows'] ?? [];
        if (!is_array($in) || count($in) > 300) store_fail(400, 'At most 300 plan rows a day');
        $rows = [];
        foreach ($in as $r) { $x = ole_plan_row($r); if ($x) $rows[] = $x; }
        if ($planSup) {   // the supervisor changes only the rows of its own lines; the other lines' rows stay as they are
            $rows = array_values(array_filter($rows, fn($r) => auth_line_ok((int)$r['line'])));
            $old = store_read('ole_plan', ['plans' => []])['plans'][$date] ?? [];
            foreach ((array)($old['rows'] ?? []) as $r) if (!auth_line_ok((int)($r['line'] ?? 0))) $rows[] = $r;
            if (!is_array($body['totals'] ?? null)) $body['totals'] = [];   // a totals that is not a list would break the joining below
            foreach ((array)($old['totals'] ?? []) as $l => $v) if (!auth_line_ok((int)$l) && !isset($body['totals'][$l])) $body['totals'][$l] = $v;
            if (!empty($body['clear'])) { unset($body['clear']); $rows = array_values(array_filter($rows, fn($r) => !auth_line_ok((int)$r['line']))); }
        }
        // 30-11-2026: the sheet's own total of each line (optional): line 1–99 → pieces
        $tot = [];
        foreach ((is_array($body['totals'] ?? null) ? $body['totals'] : []) as $l => $v) { if (preg_match('/^[1-9]\d?$/', (string)$l) && is_numeric($v) && (int)$v > 0 && (int)$v <= 1000000) $tot[(string)$l] = (int)$v; }
        $plan = $rows && empty($body['clear']) ? ['date' => $date, 'rows' => $rows, 'by' => (string)($me['user'] ?? 'admin'), 'at' => ems_now()] + ($tot ? ['totals' => (object)$tot] : [])
            + (is_numeric($body['less'] ?? null) && (int)$body['less'] > 0 && (int)$body['less'] <= 10000 ? ['less' => (int)$body['less']] : []) : null;   // 11-12-2026: the safety qty taken off every line (the totals carry it)
        store_update('ole_plan', function (array $d) use ($date, $plan) { $l = $d['plans'] ?? []; if ($plan) $l[$date] = $plan; else unset($l[$date]); ksort($l); return ['plans' => $l]; }, ['plans' => []]);
        store_send(json_encode(['ok' => true, 'plan' => $plan], JSON_UNESCAPED_UNICODE));
        exit;
    }
    if ($action === 'cost') {   // 30-11-2026: ₹ per reworked piece (admin)
        if (!$isAdmin) store_fail(403, 'Only the admin can change the cost rate.');
        $c = ole_cost_clean($body) + ['by' => (string)($me['user'] ?? 'admin'), 'at' => ems_now()];
        store_update('ole_cost', fn(array $d) => $c, []);
        store_send(json_encode(['ok' => true, 'cost' => $c], JSON_UNESCAPED_UNICODE));
        exit;
    }
    if ($action === 'reasons') {
        if (!$isAdmin) store_fail(403, 'Only the admin can change the reason list.');
        $r = ole_clean_reasons((array)($body['reasons'] ?? []));
        store_update('ole_reasons', fn() => $r, []);
        echo json_encode(['ok' => true, 'reasons' => $r], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($action === 'reasonSet') {   // 31-12-2026: one reason of the list — the admin: its department and owner; a department login: the owner of its own reasons, a new reason of its own
        require_once __DIR__ . '/../lib/dept.php';
        $kind = (string)($body['kind'] ?? ''); $reason = ole_txt($body['reason'] ?? '', 60);
        if (!in_array($kind, [...OLE_KINDS, 'perf'], true) || $reason === '') store_fail(400, 'Which reason?');
        $err = null;
        store_update('ole_reasons', function (array $d) use ($kind, $reason, $body, $isAdmin, $me, &$err) {
            $R = ole_reasons(); $hit = null;
            foreach ($R[$kind] as $i => $r) if (strcasecmp((string)$r['reason'], $reason) === 0) $hit = $i;
            $dept = ole_txt($body['dept'] ?? '', 40);
            if ($hit === null) {
                if (empty($body['add']) || $dept === '') { $err = [400, 'This reason is not in the list.']; return $d; }
                if (!dp_may($me, $dept)) { $err = [403, 'Only the admin or a login of this department can add its reason.']; return $d; }
                if (count($R[$kind]) >= 80) { $err = [400, 'The list is full (80 reasons).']; return $d; }
                $R[$kind][] = ['reason' => $reason, 'dept' => dp_name($dept), 'owner' => ole_txt($body['owner'] ?? '', 60)];
            } else {
                if (!empty($body['add'])) { $err = [400, 'This reason is already in the list (' . $R[$kind][$hit]['dept'] . ').']; return $d; }
                if (!dp_may($me, (string)$R[$kind][$hit]['dept'])) { $err = [403, 'Only the admin or a login of this department can change this reason.']; return $d; }
                if (array_key_exists('owner', $body)) $R[$kind][$hit]['owner'] = ole_txt($body['owner'], 60);
                if ($dept !== '') { if (!$isAdmin) { $err = [403, 'Only the admin can give a reason to another department.']; return $d; } $R[$kind][$hit]['dept'] = $dept; }
            }
            unset($R["station"], $R["quality"]);   // the stations and the quality targets stay as they are
            return ole_clean_reasons($R);
        }, []);
        if ($err) store_fail($err[0], $err[1]);
        echo json_encode(['ok' => true, 'reasons' => ole_reasons()], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($action === 'rca') {
        $myDept = strtolower(trim((string)($me['dept'] ?? '')));
        $entries = store_read('ole_hourly', ['entries' => []])['entries'] ?? [];
        $in = (array)($body['items'] ?? []);
        if (!$in || count($in) > 100) store_fail(400, 'Send 1–100 RCA items');
        $clean = [];
        foreach ($in as $it) {
            $it = (array)$it;
            $d = (string)($it['date'] ?? ''); $line = (int)($it['line'] ?? 0); $kind = (string)($it['kind'] ?? ''); $reason = ole_txt($it['reason'] ?? '', 60);
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) || $line < 1 || !in_array($kind, [...OLE_KINDS, 'perf', 'bd'], true) || $reason === '') store_fail(400, 'date, line, kind and reason are needed');   // 22-12-2026: 'perf' = a performance-loss row of losses
            if (!auth_line_ok($line)) store_fail(403, "This login cannot see Line $line.");
            // the loss must exist; its department comes from the saved rows (not from the browser)
            $field = ['stop' => 'stops', 'loss' => 'losses', 'perf' => 'losses', 'reject' => 'rejects', 'rework' => 'rework', 'bd' => ''][$kind];
            $dept = null;
            // 28-12-2026: 'bd' = a breakdown ticket of Maintenance (reason "machine: problem", as the screen names it: utils/mnt.js bdName)
            if ($kind === 'bd') foreach ((store_read('kpi_rec_breakdown', ['rows' => []])['rows'] ?? []) as $t) {
                if (($t['date'] ?? '') === $d && (int)($t['line'] ?? 0) === $line && ole_txt(($t['machine'] ?? '') . ': ' . ($t['reason'] ?? ''), 60) === $reason) { $dept = 'Maint'; break; }
            }
            foreach ($kind === 'bd' ? [] : $entries as $e) {
                if (($e['date'] ?? '') !== $d || (int)($e['line'] ?? 0) !== $line) continue;
                foreach ((array)($e[$field] ?? []) as $r) if (($kind !== 'perf' || ($r['type'] ?? '') === 'perf') && strcasecmp((string)($r['reason'] ?? ''), $reason) === 0) { $dept = (string)($r['dept'] ?? 'Not set'); $reason = (string)$r['reason']; }
            }
            if ($dept === null) store_fail(400, 'No ' . ($kind === 'bd' ? 'breakdown' : $kind) . " \"$reason\" on Line $line, $d.");
            // one department under one name (as the RCA page shows it): Maintenance = Maint, Production = Prod …
            $alias = ['production' => 'prod', 'maintenance' => 'maint', 'stores / scm' => 'kitting store', 'sqa / purchase' => 'supplier'];
            $dn = function ($d) use ($alias) { $d = strtolower(trim((string)$d)); return $alias[$d] ?? $d; };
            // 01-12-2026 (plant): the Quality CAPA (rework / rejection) can be filled by any login, of any department;
            // 17-12-2026 (plant: "loss wala RCA sb bhar saken, Ajay prod wala bhi, sare"): the idle-time (loss) RCA too
            $anyDept = true;
            if (!$isAdmin && !$anyDept && ($myDept === '' || $dn($myDept) !== $dn($dept))) store_fail(403, "Only the admin or a $dept login can write this RCA.");
            // 01-12-2026: the responsible department can be chosen on the CAPA form (it stays with the RCA; the entry keeps its own)
            $pick = ole_txt($it['dept'] ?? '', 40);
            if ($pick !== '') $dept = $pick;
            $status = in_array($it['status'] ?? '', ['submitted', 'closed'], true) ? $it['status'] : 'submitted';
            if ($status === 'closed' && !$isAdmin && trim((string)($it['action'] ?? '')) === '') store_fail(400, 'Write the corrective action before closing.');
            $td = (string)($it['targetDate'] ?? '');
            // 20-11-2026: 5-Why (why 1 … why 5) and the close date (the day the action was done; today when closed without one)
            $whys = array_slice(array_map(fn($w) => ole_txt($w, 300), array_values((array)($it['whys'] ?? []))), 0, 7);   // 27-11-2026: up to 7 whys (3 at least on the form)
            while ($whys && end($whys) === '') array_pop($whys);
            $cd = (string)($it['closeDate'] ?? '');
            $cd = preg_match('/^\d{4}-\d{2}-\d{2}$/', $cd) ? $cd : '';
            if ($status === 'closed' && $cd === '') $cd = substr(ems_now(), 0, 10);
            if ($status !== 'closed') $cd = '';
            // 20-11-2026: evidence — photos / files added through files.php (only ids that were really uploaded for an RCA)
            $ev = ole_evidence((array)($it['evidence'] ?? []), $files ??= (store_read('ole_files', ['files' => []])['files'] ?? []));
            $rc = ole_txt($it['rootCause'] ?? '', 1000);
            if ($rc === '' && $whys) { $nz = array_values(array_filter($whys, fn($w) => $w !== '')); $rc = $nz ? end($nz) : ''; }   // the last why is the root cause
            $capa = capa_clean($it['capa'] ?? null);   // 24-11-2026: the CAPA form (null: not sent — the saved one is kept)
            // 27-11-2026: the 6M category of the root cause (Man · Machine · Material · Method · Measurement · Environment)
            $cat = in_array($it['cat'] ?? '', ['Man', 'Machine', 'Material', 'Method', 'Measurement', 'Environment'], true) ? $it['cat'] : '';
            $clean[] = ['date' => $d, 'line' => $line, 'kind' => $kind, 'reason' => $reason, 'dept' => $dept, 'capa' => $capa, 'cat' => $cat,
                'rootCause' => $rc, 'whys' => $whys, 'action' => ole_txt($it['action'] ?? '', 1000), 'preventive' => ole_txt($it['preventive'] ?? '', 1000),
                'owner' => ole_txt($it['owner'] ?? '', 60), 'targetDate' => preg_match('/^\d{4}-\d{2}-\d{2}$/', $td) ? $td : '', 'closeDate' => $cd, 'status' => $status, 'evidence' => array_key_exists('evidence', $it) ? $ev : null];
            if ($clean[count($clean) - 1]['rootCause'] === '') store_fail(400, 'Write the root cause.');
        }
        $now = ems_now(); $who = (string)($me['user'] ?? 'admin');
        store_update('ole_rca', function (array $d) use ($clean, $now, $who) {
            $list = $d['items'] ?? [];
            foreach ($clean as $c) {
                $k = "{$c['date']}|{$c['line']}|{$c['kind']}|{$c['reason']}";
                if ($c['evidence'] === null) $c['evidence'] = $list[$k]['evidence'] ?? [];   // an older page that sends no evidence keeps it
                if ($c['capa'] === null) { if (isset($list[$k]['capa'])) $c['capa'] = $list[$k]['capa']; else unset($c['capa']); }
                $list[$k] = $c + ['submittedBy' => $list[$k]['submittedBy'] ?? $who, 'submittedAt' => $list[$k]['submittedAt'] ?? $now, 'updatedBy' => $who, 'updatedAt' => $now]
                           + ($c['status'] === 'closed' ? ['closedBy' => $who, 'closedAt' => $now] : []);
            }
            return ['items' => $list];
        }, ['items' => []]);
        echo json_encode(['ok' => true, 'saved' => count($clean)], JSON_UNESCAPED_UNICODE);
        exit;
    }
    // 27-11-2026: the admin takes RCAs out (saved by mistake) — never deleted: they go to the archive 'ole_rca_removed'
    // with who / when, and can be put back (action rcaRestore). action rcaRemoved lists the archive.
    if ($action === 'rcaRemove' || $action === 'rcaRestore' || $action === 'rcaRemoved') {
        if (!$isAdmin) store_fail(403, 'Only the admin can remove or restore RCAs.');
        if ($action === 'rcaRemoved') { echo json_encode(['items' => array_values(store_read('ole_rca_removed', ['items' => []])['items'] ?? [])], JSON_UNESCAPED_UNICODE); exit; }
        $keys = [];
        foreach ((array)($body['keys'] ?? []) as $k) { $k = (string)$k; if (preg_match('/^\d{4}-\d{2}-\d{2}\|\d{1,2}\|(stop|loss|reject|rework)\|.{1,60}$/u', $k)) $keys[$k] = true; }
        if (!$keys || count($keys) > 500) store_fail(400, 'Send 1–500 RCA keys');
        $now = ems_now(); $who = (string)($me['user'] ?? 'admin'); $moved = 0;
        if ($action === 'rcaRemove') {
            $took = [];
            store_update('ole_rca', function (array $d) use ($keys, &$took) {
                $list = $d['items'] ?? [];
                foreach (array_keys($keys) as $k) if (isset($list[$k])) { $took[$k] = $list[$k]; unset($list[$k]); }
                return ['items' => $list];
            }, ['items' => []]);
            if ($took) store_update('ole_rca_removed', function (array $d) use ($took, $now, $who) {
                $arc = $d['items'] ?? [];
                foreach ($took as $k => $r) $arc[] = ['key' => $k, 'rec' => $r, 'removedBy' => $who, 'removedAt' => $now];
                return ['items' => array_slice($arc, -5000)];
            }, ['items' => []]);
            $moved = count($took);
        } else {
            $back = [];
            store_update('ole_rca_removed', function (array $d) use ($keys, &$back) {
                $arc = $d['items'] ?? []; $keep = [];
                foreach ($arc as $a) { $k = (string)($a['key'] ?? ''); if (isset($keys[$k]) && !isset($back[$k])) $back[$k] = $a['rec']; else $keep[] = $a; }
                return ['items' => $keep];
            }, ['items' => []]);
            if ($back) store_update('ole_rca', function (array $d) use ($back) {
                $list = $d['items'] ?? [];
                foreach ($back as $k => $r) if (!isset($list[$k])) $list[$k] = $r;   // a newer RCA written meanwhile wins
                return ['items' => $list];
            }, ['items' => []]);
            $moved = count($back);
        }
        echo json_encode(['ok' => true, 'moved' => $moved], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($action === 'verify') {   // 07-12-2026: Quality verification (see the head of this file)
        require_once __DIR__ . '/../lib/oleverify.php';
        $vOwn = $isAdmin ? [] : array_values(array_map('strval', (array)($me['pages'] ?? [])));
        if (!$isAdmin && !$vOwn) {
            $mv = ui_clean(store_read('ui_settings'))['management']['pages'] ?? [];
            $vOwn = array_values(array_map(fn($p) => (string)$p['id'], array_filter($mv, fn($p) => !empty($p['on']))));
        }
        if (!$isAdmin && !($me && ($me['role'] ?? '') === 'management' && in_array('qverify', $vOwn, true))) store_fail(403, 'This login cannot verify the Quality entry (page Quality verification).');
        $items = array_slice(array_values((array)($body['items'] ?? [])), 0, OV_MAX_ITEMS);
        if (!$items) store_fail(400, 'items missing');
        $clean = array_map('ov_clean_item', $items);
        $who = (string)($me['user'] ?? 'admin'); $now = ems_now();
        $entries = store_read('ole_hourly', ['entries' => []])['entries'] ?? [];
        // 07-12-2026: corrections made on the verification page (fix) — cleaned like a save, checked before anything is written
        $fixes = [];
        foreach ($items as $i => $it) {
            if (!is_array($it) || !isset($it['fix'])) continue;
            $c = $clean[$i];
            if ($c['status'] !== 'ok') store_fail(400, 'A correction is saved as verified (status ok).');
            $k = $c['date'] . '|' . $c['line'] . '|' . $c['hour'];
            $old = (array)($entries[$k] ?? []);
            if (!ov_has_quality($old ?: null)) store_fail(400, "Nothing filled to correct: Line {$c['line']} {$c['date']} " . sprintf('%02d:00', $c['hour']) . '.');
            $f = (array)$it['fix'];
            $q = ole_clean(['date' => $c['date'], 'line' => $c['line'], 'hour' => $c['hour'], 'stops' => [], 'losses' => [],
                'rejects' => (array)($f['rejects'] ?? []), 'rework' => (array)($f['rework'] ?? [])], ole_reasons());
            $fixes[$k] = ['rejects' => $q['rejects'], 'rework' => $q['rework']];
        }
        foreach ($clean as $c) {
            if (!auth_line_ok($c['line'])) store_fail(403, "This login cannot verify Line {$c['line']}.");
            $k = $c['date'] . '|' . $c['line'] . '|' . $c['hour'];
            if ($c['status'] === 'clear') continue;
            if (!ov_has_quality($entries[$k] ?? null)) store_fail(400, "Nothing filled to verify: Line {$c['line']} {$c['date']} " . sprintf('%02d:00', $c['hour']) . '.');
            if (!$isAdmin && strcasecmp((string)($entries[$k]['updatedBy'] ?? ''), $who) === 0) store_fail(403, 'Your own entry is verified by another person.');
        }
        if ($fixes) {
            store_update('ole_hourly', function (array $d) use ($fixes, $who, $now, &$entries) {
                $l = $d['entries'] ?? [];
                foreach ($fixes as $k => $q) {
                    $e = (array)($l[$k] ?? []);
                    if (!$e) continue;
                    $e['rejects'] = $q['rejects']; $e['rework'] = $q['rework'];
                    if (!$q['rejects'] && !$q['rework']) { $e['noQ'] = true; $e['noQBy'] = $who; $e['noQAt'] = $now; }
                    else unset($e['noQ'], $e['noQBy'], $e['noQAt']);
                    $e['fixedBy'] = $who; $e['fixedAt'] = $now;   // the filler (updatedBy) stays
                    $l[$k] = $e; $entries[$k] = $e;
                }
                return ['entries' => $l];
            }, ['entries' => []]);
        }
        $out = [];
        store_update('ole_verify', function (array $d) use ($clean, $entries, $who, $now, &$out) {
            $l = $d['items'] ?? [];
            foreach ($clean as $c) {
                $k = $c['date'] . '|' . $c['line'] . '|' . $c['hour'];
                if ($c['status'] === 'clear') { unset($l[$k]); $out[$k] = null; continue; }
                $l[$k] = $c + ['by' => $who, 'at' => $now, 'sig' => ov_sig($entries[$k])];
                $out[$k] = $l[$k] + ['state' => $c['status']];
            }
            return ['items' => $l];
        }, ['items' => []]);
        $fixed = []; foreach (array_keys($fixes) as $k) $fixed[$k] = $entries[$k] ?? null;
        echo json_encode(['ok' => true, 'items' => (object)$out, 'entries' => (object)$fixed], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if (!in_array($action, ['save', 'day', 'setup', 'kpi'], true)) store_fail(400, 'action must be save, day, setup, kpi, reasons, rca or verify');
    $canFill = $isAdmin || ($me && ($me['role'] ?? '') === 'management' && !empty($me['oleEdit']));
    if (!$canFill) store_fail(403, 'This login cannot fill the OLE entries. The admin can allow it under Users and passwords.');
    // A login with its own page list (Users & logins) fills only what its pages show: Loss entry → stoppage / loss
    // minutes and "line off all day"; Quality entry → rejection / rework; Morning entry → the morning setup.
    // The other values of the same hour stay as they are. (No own list: the pages ticked in Setup → Management view.)
    $own = $isAdmin ? [] : array_values(array_map('strval', (array)($me['pages'] ?? [])));
    if (!$isAdmin && !$own) {
        $mv = ui_clean(store_read('ui_settings'))['management']['pages'] ?? [];
        $own = array_values(array_map(fn($p) => (string)$p['id'], array_filter($mv, fn($p) => !empty($p['on']))));
    }
    $may = fn(string $page): bool => $isAdmin || in_array($page, $own, true);
    if ($action === 'kpi') {   // KPI entry: the report's own numbers of one line and day
        if (!$may('kpientry')) store_fail(403, 'This login does not have the KPI entry page.');
        $date = (string)($body['date'] ?? ''); $ln = (int)($body['line'] ?? 0);
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || $ln < 1 || $ln > 20) store_fail(400, 'date and line are needed');
        if (!auth_line_ok($ln)) store_fail(403, "This login cannot fill Line $ln.");
        $row = ['date' => $date, 'line' => $ln];
        $any = false;
        foreach (OLE_KPI_FIELDS as $f => $max) {
            $v = $body[$f] ?? null;
            if ($v === null || $v === '') continue;
            if (!is_numeric($v) || (float)$v < 0 || (float)$v > $max) store_fail(400, "$f must be a number from 0 to $max");
            $row[$f] = round((float)$v, 2); $any = true;
        }
        $note = ole_txt($body['note'] ?? '', 300);
        if ($note !== '') { $row['note'] = $note; $any = true; }
        $row['by'] = (string)($me['user'] ?? 'admin'); $row['at'] = ems_now();
        store_update('ole_kpi', function (array $d) use ($row, $any) { $l = $d['rows'] ?? []; $k = $row['date'] . '|' . $row['line']; if ($any) $l[$k] = $row; else unset($l[$k]); return ['rows' => $l]; }, ['rows' => []]);
        store_send(json_encode(['ok' => true, 'row' => $any ? $row : null], JSON_UNESCAPED_UNICODE));
        exit;   // 20-11-2026: the answer ends here (it went on into the hour save below: a second answer and an empty save)
    }
    if ($action === 'setup') {   // morning entry: manpower + that day's shift of one line (clear:true removes it)
        if (!$may('daily')) store_fail(403, 'This login does not have the Morning entry page.');
        $date = (string)($body['date'] ?? ''); $ln = (int)($body['line'] ?? 0);
        if (!empty($body['clear'])) {
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || $ln < 1) store_fail(400, 'date and line are needed');
            if (!auth_line_ok($ln)) store_fail(403, "This login cannot fill Line $ln.");
            store_update('ole_setup', function (array $d) use ($date, $ln) { $l = $d['setups'] ?? []; unset($l["$date|$ln"]); return ['setups' => $l]; }, ['setups' => []]);
            echo json_encode(['ok' => true, 'cleared' => true], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $c = ole_clean_setup($body);
        if (!auth_line_ok($c['line'])) store_fail(403, "This login cannot fill Line {$c['line']}.");
        $now = ems_now(); $who = (string)($me['user'] ?? 'admin');
        $row = $c + ['by' => $who, 'at' => $now];
        store_update('ole_setup', function (array $d) use ($row) { $l = $d['setups'] ?? []; $l[$row['date'] . '|' . $row['line']] = $row; return ['setups' => $l]; }, ['setups' => []]);
        echo json_encode(['ok' => true, 'setup' => $row], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($action === 'day') {
        // 01-12-2026: Line off is on the Morning entry too
        if (!$may('oleentry') && !$may('lqentry') && !$may('daily')) store_fail(403, 'This login does not have the Loss entry or the Morning entry page.');
        $c = ole_clean_day($body);
        if (!auth_line_ok($c['line'])) store_fail(403, "This login cannot fill Line {$c['line']}.");
        $now = ems_now(); $who = (string)($me['user'] ?? 'admin');
        store_update('ole_days', function (array $d) use ($c, $now, $who) {
            $list = $d['days'] ?? [];
            $k = $c['date'] . '|' . $c['line'];
            if ($c['off']) $list[$k] = ['date' => $c['date'], 'line' => $c['line'], 'reason' => $c['reason'], 'note' => $c['note'], 'by' => $who, 'at' => $now];
            else unset($list[$k]);
            return ['days' => $list];
        }, ['days' => []]);
        echo json_encode(['ok' => true, 'off' => $c['off']], JSON_UNESCAPED_UNICODE);
        exit;
    }
    // "Loss & quality entry" (lqentry, 19-11-2026) fills both parts of the hour
    $mayLoss = $may('oleentry') || $may('lqentry'); $mayQuality = $may('qentry') || $may('lqentry');
    if (!$mayLoss && !$mayQuality) store_fail(403, 'This login has neither the Loss entry nor the Quality entry page.');
    $in = (array)($body['entries'] ?? []);
    if (count($in) > 500) store_fail(400, 'Too many entries at once');
    $reasons = ole_reasons();
    $clean = array_map(fn($e) => ole_clean((array)$e, $reasons), $in);
    // 23-11-2026: which part of the hour the page writes — 'loss' (Loss entry), 'quality' (Quality entry) or 'both';
    // the other part stays as the server has it, so two people on the two pages never wipe each other's rows
    foreach ($in as $i => $e) { $p = is_array($e) ? (string)($e['part'] ?? '') : ''; $clean[$i]['part'] = in_array($p, ['loss', 'quality'], true) ? $p : 'both'; }
    foreach ($clean as $e) if (!auth_line_ok($e['line'])) store_fail(403, "This login cannot fill Line {$e['line']}.");
    $now = ems_now();
    $who = (string)($me['user'] ?? 'admin');
    store_update('ole_hourly', function (array $d) use ($clean, $now, $who, $mayLoss, $mayQuality) {
        $list = $d['entries'] ?? [];
        foreach ($clean as $e) {
            $k = $e['date'] . '|' . $e['line'] . '|' . $e['hour'];
            $old = (array)($list[$k] ?? []);
            $part = $e['part'] ?? 'both'; unset($e['part']);
            if (!$mayLoss || $part === 'quality') {   // only Quality entry: the loss part (and its "No loss") stays as it was
                $e['stops'] = $old['stops'] ?? []; $e['losses'] = $old['losses'] ?? [];
                unset($e['noLoss']); if (!empty($old['noLoss'])) { $e['noLoss'] = true; $e['noLossBy'] = $old['noLossBy'] ?? ''; $e['noLossAt'] = $old['noLossAt'] ?? ''; }
            } elseif (!empty($e['noLoss'])) {   // who checked the hour and when (kept when it was already checked)
                $e['noLossBy'] = !empty($old['noLoss']) ? ($old['noLossBy'] ?? $who) : $who;
                $e['noLossAt'] = !empty($old['noLoss']) ? ($old['noLossAt'] ?? $now) : $now;
            }
            if (!$mayQuality || $part === 'loss') {   // only Loss entry: the quality part (and its "No defects") stays as it was
                $e['rejects'] = $old['rejects'] ?? []; $e['rework'] = $old['rework'] ?? [];
                unset($e['noQ']); if (!empty($old['noQ'])) { $e['noQ'] = true; $e['noQBy'] = $old['noQBy'] ?? ''; $e['noQAt'] = $old['noQAt'] ?? ''; }
            } elseif (!empty($e['noQ'])) {
                $e['noQBy'] = !empty($old['noQ']) ? ($old['noQBy'] ?? $who) : $who;
                $e['noQAt'] = !empty($old['noQ']) ? ($old['noQAt'] ?? $now) : $now;
            }
            $empty = !$e['stops'] && !$e['losses'] && !$e['rejects'] && !$e['rework'] && $e['note'] === '' && empty($e['noLoss']) && empty($e['noQ']);
            if ($empty) unset($list[$k]); else $list[$k] = $e + ['updatedAt' => $now, 'updatedBy' => $who];
        }
        return ['entries' => $list];
    }, ['entries' => []]);
    echo json_encode(['ok' => true, 'saved' => count($clean)], JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    store_fail(400, $e->getMessage());
} catch (Throwable $e) {
    store_fail(500, 'Could not save: ' . $e->getMessage());
}
