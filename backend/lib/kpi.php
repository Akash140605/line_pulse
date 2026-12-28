<?php
/**
 * kpi.php (05-12-2026, plant: "all the KPIs in the software, a setup for the admin, a KPI menu with sub menus, proper
 * entries, the wrong model names of quality mapped") — the 38 KPIs of the plant's KPI list:
 *
 *   kpi_setup         { kpis: {id: {on, target, owner}}, masters: {name: [rows]}, alias: {"typed name": "MES model"},
 *                       entry: {freeText: bool} }                      — admin (Setup → KPI setup)
 *   kpi_rec_<coll>    { rows: {id: {id, date, line, …fields, by, at}} } — entries of the KPI pages (KPI menu)
 *
 * The fields of every entry and master are defined here once (KPI_COLLECTIONS / KPI_MASTERS): the screens read them from
 * GET kpi.php (schema), so a form and its check never differ. The line databases are never written.
 * Model alias: a model name written on a quality / loss row that is not the MES model (e.g. "1005 NNNHS") is shown as the
 * MES model the admin chose — at read time (ole.php GET); the saved rows stay as they were written.
 */
declare(strict_types=1);

const KPI_LINE_MAX = 20;
const KPI_ROWS_MAX = 60000;     // rows kept per entry collection (oldest go first)
const KPI_MASTER_MAX = 3000;    // rows per master list
const KPI_KEEP_DAYS = 800;      // entries older than this are dropped when the collection is saved

/** The 38 KPI ids of the plant's list (Sr 1 … 38) — mirrors frontend utils/kpiCatalog.js */
const KPI_IDS = [
    'tva', 'hourly', 'shift', 'modelwise', 'lineeff', 'uph', 'schedule',
    'takt', 'lossmin', 'lossrs', 'ole',
    'fpy', 'rejpct', 'rwkpct', 'defects', 'rca', 'copq',
    'trace', 'childpart', 'functest', 'hvir', 'leak', 'fpalpa',
    'upmh', 'manstation', 'skill', 'absent', 'ot', 'labourcost',
    'bdpct', 'bdreasons', 'mtbf', 'mttr', 'pm', 'spares',
    'sapord', 'scrappost', 'fgxfer',
];

const KPI_TESTS = ['Function', 'HVIR', 'Leak', 'Performance'];
const KPI_YESNO = ['Yes', 'No'];

/**
 * Entry collections: page = the KPI page whose login may fill it; fields: k, label, type (text · int · num · time ·
 * select · shift · station · machine · operator · spare · model), req = needed, max / opts.
 * Every row also has date and line.
 */
const KPI_COLLECTIONS = [
    'manpower' => ['page' => 'kpiman', 'label' => 'Manpower & attendance (per line, day and shift)', 'fields' => [
        ['k' => 'shift', 'label' => 'Shift', 'type' => 'shift'],
        ['k' => 'planned', 'label' => 'Planned headcount', 'type' => 'int', 'max' => 5000, 'req' => true],
        ['k' => 'present', 'label' => 'Present', 'type' => 'int', 'max' => 5000, 'req' => true],
        ['k' => 'normalHrs', 'label' => 'Normal man-hours', 'type' => 'num', 'max' => 100000],
        ['k' => 'otHrs', 'label' => 'OT man-hours', 'type' => 'num', 'max' => 100000],
        ['k' => 'otPeople', 'label' => 'OT people', 'type' => 'int', 'max' => 5000],   // 15-12-2026: OT % tab (OT people × hours each)
        ['k' => 'deployed', 'label' => 'Operators deployed', 'type' => 'int', 'max' => 5000],
        ['k' => 'skilled', 'label' => 'Deployed with the required skill', 'type' => 'int', 'max' => 5000],
        ['k' => 'wage', 'label' => 'Wages ₹', 'type' => 'num', 'max' => 1e9],
        ['k' => 'otCost', 'label' => 'OT cost ₹', 'type' => 'num', 'max' => 1e9],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'deploy' => ['page' => 'kpiman', 'label' => 'Manpower per station (actual vs standard)', 'fields' => [
        ['k' => 'shift', 'label' => 'Shift', 'type' => 'shift'],
        ['k' => 'station', 'label' => 'Station', 'type' => 'station', 'req' => true],
        ['k' => 'std', 'label' => 'Standard manpower', 'type' => 'int', 'max' => 500],
        ['k' => 'actual', 'label' => 'Actual manpower', 'type' => 'int', 'max' => 500, 'req' => true],
        // 14-12-2026 (plant: "operator name, punch code bhi dal do"): the people at the station — "Name|Punch code; Name|Punch code"
        ['k' => 'ops', 'label' => 'Operators (name | punch code)', 'type' => 'text'],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'stationct' => ['page' => 'kpiline', 'label' => 'Station cycle time (time study)', 'fields' => [
        ['k' => 'station', 'label' => 'Station', 'type' => 'station', 'req' => true],
        ['k' => 'model', 'label' => 'Model', 'type' => 'model'],
        ['k' => 'cycleSec', 'label' => 'Cycle time (s)', 'type' => 'num', 'max' => 3600, 'req' => true],
        ['k' => 'taktSec', 'label' => 'Takt time (s)', 'type' => 'num', 'max' => 3600],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'trace' => ['page' => 'kpitest', 'label' => 'Serial traceability (operator and station per serial)', 'fields' => [
        ['k' => 'serial', 'label' => 'Serial no.', 'type' => 'text', 'req' => true],
        ['k' => 'model', 'label' => 'Model', 'type' => 'model'],
        ['k' => 'shift', 'label' => 'Shift', 'type' => 'shift'],
        ['k' => 'station', 'label' => 'Station', 'type' => 'station'],
        ['k' => 'operator', 'label' => 'Operator', 'type' => 'operator'],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'childpart' => ['page' => 'kpitest', 'label' => 'Child part scan (poka-yoke)', 'fields' => [
        ['k' => 'serial', 'label' => 'Serial no.', 'type' => 'text', 'req' => true],
        ['k' => 'model', 'label' => 'Model', 'type' => 'model'],
        ['k' => 'part', 'label' => 'Child part', 'type' => 'text', 'req' => true],
        ['k' => 'barcode', 'label' => 'Part barcode', 'type' => 'text'],
        ['k' => 'result', 'label' => 'Result', 'type' => 'select', 'opts' => ['OK', 'NG'], 'req' => true],
        ['k' => 'stopped', 'label' => 'Line stopped', 'type' => 'select', 'opts' => KPI_YESNO],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'tests' => ['page' => 'kpitest', 'label' => 'Test results (function, HVIR / safety, leak, performance)', 'fields' => [
        ['k' => 'serial', 'label' => 'Serial no.', 'type' => 'text', 'req' => true],
        ['k' => 'model', 'label' => 'Model', 'type' => 'model'],
        ['k' => 'test', 'label' => 'Test', 'type' => 'select', 'opts' => KPI_TESTS, 'req' => true],
        ['k' => 'attempt', 'label' => 'Attempt', 'type' => 'select', 'opts' => ['First', 'Retest']],
        ['k' => 'result', 'label' => 'Result', 'type' => 'select', 'opts' => ['Pass', 'Fail'], 'req' => true],
        ['k' => 'values', 'label' => 'Values (e.g. HV 1.5 kV, IR 120 MΩ)', 'type' => 'text'],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'fpa' => ['page' => 'kpitest', 'label' => 'FPA / LPA audit (first / last unit approval)', 'fields' => [
        ['k' => 'shift', 'label' => 'Shift', 'type' => 'shift'],
        ['k' => 'type', 'label' => 'Type', 'type' => 'select', 'opts' => ['FPA', 'LPA'], 'req' => true],
        ['k' => 'trigger', 'label' => 'For', 'type' => 'select', 'opts' => ['Shift start', 'Model change', 'Shift end']],
        ['k' => 'model', 'label' => 'Model', 'type' => 'model', 'req' => true],
        ['k' => 'result', 'label' => 'Result', 'type' => 'select', 'opts' => ['OK', 'NG'], 'req' => true],
        ['k' => 'approver', 'label' => 'Approved by', 'type' => 'text', 'req' => true],
        ['k' => 'time', 'label' => 'Time', 'type' => 'time'],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'breakdown' => ['page' => 'kpimnt', 'label' => 'Breakdown ticket', 'fields' => [
        ['k' => 'machine', 'label' => 'Machine', 'type' => 'machine', 'req' => true],
        ['k' => 'btype', 'label' => 'Breakdown type', 'type' => 'text'],   // 09-12-2026: B1 / B2 … of the escalation matrix
        ['k' => 'reason', 'label' => 'Reason', 'type' => 'text', 'req' => true],
        ['k' => 'start', 'label' => 'Stopped at', 'type' => 'time', 'req' => true],
        ['k' => 'attend', 'label' => 'Attended at', 'type' => 'time'],
        ['k' => 'end', 'label' => 'Running again at', 'type' => 'time', 'req' => true],
        ['k' => 'by2', 'label' => 'Attended by', 'type' => 'text'],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    // 08-12-2026: a breakdown ticket that is still open (Maintenance page): on closing it becomes a 'breakdown' row
    'bdopen' => ['page' => 'kpimnt', 'label' => 'Open breakdown ticket', 'fields' => [
        ['k' => 'machine', 'label' => 'Machine', 'type' => 'machine', 'req' => true],
        ['k' => 'btype', 'label' => 'Breakdown type', 'type' => 'text'],   // 09-12-2026: B1 / B2 … of the escalation matrix
        ['k' => 'station', 'label' => 'Station', 'type' => 'text'],
        ['k' => 'reason', 'label' => 'Problem', 'type' => 'text', 'req' => true],
        ['k' => 'start', 'label' => 'Stopped at', 'type' => 'time', 'req' => true],
        ['k' => 'attend', 'label' => 'Attended at', 'type' => 'time'],
        ['k' => 'by2', 'label' => 'Attended by', 'type' => 'text'],
        ['k' => 'raisedBy', 'label' => 'Raised by', 'type' => 'text'],
        ['k' => 'andon', 'label' => 'Andon call', 'type' => 'text'],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'pm' => ['page' => 'kpimnt', 'label' => 'Preventive maintenance (PM) done', 'fields' => [
        ['k' => 'machine', 'label' => 'Machine', 'type' => 'machine', 'req' => true],
        ['k' => 'task', 'label' => 'PM task', 'type' => 'text', 'req' => true],
        ['k' => 'status', 'label' => 'Status', 'type' => 'select', 'opts' => ['Done', 'Not done'], 'req' => true],
        ['k' => 'checks', 'label' => 'Checklist', 'type' => 'text', 'len' => 4000],   // 28-12-2026: the check sheet — "point: OK; point: NG (remark)"
        ['k' => 'due', 'label' => 'Planned for', 'type' => 'date'],                      // 28-12-2026: the day of the plan this PM is for
        ['k' => 'delay', 'label' => 'Reason of the delay', 'type' => 'text'],
        ['k' => 'doneBy', 'label' => 'Done by', 'type' => 'text'],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'spares' => ['page' => 'kpimnt', 'label' => 'Spare part stock count', 'fields' => [
        ['k' => 'part', 'label' => 'Spare part', 'type' => 'spare', 'req' => true],
        ['k' => 'stock', 'label' => 'Stock', 'type' => 'num', 'max' => 1e7, 'req' => true],
        ['k' => 'move', 'label' => 'Movement', 'type' => 'select', 'opts' => ['Count', 'In', 'Out']],
        ['k' => 'mqty', 'label' => 'Qty moved', 'type' => 'num', 'max' => 1e7],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'sapord' => ['page' => 'kpisap', 'label' => 'SAP production orders', 'fields' => [
        ['k' => 'order', 'label' => 'Order no.', 'type' => 'text', 'req' => true],
        ['k' => 'model', 'label' => 'Model', 'type' => 'model', 'req' => true],
        ['k' => 'qty', 'label' => 'Order qty', 'type' => 'int', 'max' => 1e7, 'req' => true],
        ['k' => 'confirmed', 'label' => 'Confirmed in SAP', 'type' => 'int', 'max' => 1e7],
        ['k' => 'note', 'label' => 'Note', 'type' => 'text'],
    ]],
    'scrap' => ['page' => 'kpisap', 'label' => 'Scrap (posting to SAP)', 'fields' => [
        ['k' => 'model', 'label' => 'Model', 'type' => 'model'],
        ['k' => 'material', 'label' => 'Material / part', 'type' => 'text'],
        ['k' => 'qty', 'label' => 'Qty', 'type' => 'num', 'max' => 1e7, 'req' => true],
        ['k' => 'value', 'label' => 'Value ₹', 'type' => 'num', 'max' => 1e9],
        ['k' => 'reason', 'label' => 'Reason', 'type' => 'text'],
        ['k' => 'posted', 'label' => 'Posted in SAP', 'type' => 'select', 'opts' => KPI_YESNO, 'req' => true],
        ['k' => 'doc', 'label' => 'SAP document', 'type' => 'text'],
    ]],
    'fg' => ['page' => 'kpisap', 'label' => 'FG transfer (goods receipt in SAP)', 'fields' => [
        ['k' => 'model', 'label' => 'Model', 'type' => 'model', 'req' => true],
        ['k' => 'qty', 'label' => 'Qty', 'type' => 'int', 'max' => 1e7, 'req' => true],
        ['k' => 'carton', 'label' => 'Carton / pallet', 'type' => 'text'],
        ['k' => 'posted', 'label' => 'Posted in SAP', 'type' => 'select', 'opts' => KPI_YESNO, 'req' => true],
        ['k' => 'doc', 'label' => 'SAP document', 'type' => 'text'],
    ]],
];

/** Master lists (admin, Setup → KPI setup → Masters). line = a line number or empty (all lines). */
const KPI_MASTERS = [
    'shifts' => ['label' => 'Shifts', 'fields' => [
        ['k' => 'code', 'label' => 'Shift', 'type' => 'text', 'req' => true], ['k' => 'start', 'label' => 'Start', 'type' => 'time', 'req' => true],
        ['k' => 'end', 'label' => 'End', 'type' => 'time', 'req' => true], ['k' => 'breakMin', 'label' => 'Breaks (min)', 'type' => 'int', 'max' => 600]]],
    'stations' => ['label' => 'Stations', 'fields' => [
        ['k' => 'line', 'label' => 'Line', 'type' => 'line'], ['k' => 'code', 'label' => 'Code', 'type' => 'text', 'req' => true],
        ['k' => 'name', 'label' => 'Station', 'type' => 'text', 'req' => true], ['k' => 'stdSec', 'label' => 'Std time (s)', 'type' => 'num', 'max' => 3600],
        ['k' => 'stdMan', 'label' => 'Std manpower', 'type' => 'int', 'max' => 500],
        // 09-12-2026 (plant: "station master, MP mapping"): the area of the layout and the MPs doing the station's work
        ['k' => 'zone', 'label' => 'Area', 'type' => 'text'], ['k' => 'mps', 'label' => 'MPs (layout)', 'type' => 'text']]],
    'machines' => ['label' => 'Machines / equipment', 'fields' => [
        ['k' => 'line', 'label' => 'Line', 'type' => 'line'], ['k' => 'code', 'label' => 'Code', 'type' => 'text', 'req' => true],
        ['k' => 'name', 'label' => 'Machine', 'type' => 'text', 'req' => true], ['k' => 'type', 'label' => 'Type', 'type' => 'text']]],
    'operators' => ['label' => 'Operators & skill matrix', 'fields' => [
        ['k' => 'code', 'label' => 'ID', 'type' => 'text', 'req' => true], ['k' => 'name', 'label' => 'Name', 'type' => 'text', 'req' => true],
        ['k' => 'line', 'label' => 'Line', 'type' => 'line'], ['k' => 'skills', 'label' => 'Skilled stations (codes, comma)', 'type' => 'text']]],
    'pmplan' => ['label' => 'PM plan', 'fields' => [
        ['k' => 'machine', 'label' => 'Machine', 'type' => 'machine', 'req' => true], ['k' => 'task', 'label' => 'PM task', 'type' => 'text', 'req' => true],
        ['k' => 'freqDays', 'label' => 'Every (days)', 'type' => 'int', 'max' => 3650, 'req' => true], ['k' => 'from', 'label' => 'First due', 'type' => 'date']]],
    // 28-12-2026: the points of the PM check sheet. scope: empty = every machine, a machine type, or one machine code
    'pmchecks' => ['label' => 'PM check points', 'fields' => [
        ['k' => 'task', 'label' => 'PM task', 'type' => 'text', 'req' => true], ['k' => 'scope', 'label' => 'Machine / type (empty = all)', 'type' => 'text'],
        ['k' => 'point', 'label' => 'Check point', 'type' => 'text', 'req' => true]]],
    'spareparts' => ['label' => 'Critical spares', 'fields' => [
        ['k' => 'code', 'label' => 'Code', 'type' => 'text', 'req' => true], ['k' => 'name', 'label' => 'Spare part', 'type' => 'text', 'req' => true],
        ['k' => 'machine', 'label' => 'Machine', 'type' => 'machine'], ['k' => 'min', 'label' => 'Min stock', 'type' => 'num', 'max' => 1e7, 'req' => true],
        ['k' => 'uom', 'label' => 'Unit', 'type' => 'text']]],
    'costs' => ['label' => 'Material cost per model (COPQ)', 'fields' => [
        ['k' => 'model', 'label' => 'Model', 'type' => 'model', 'req' => true], ['k' => 'material', 'label' => 'Material cost ₹ / pc', 'type' => 'num', 'max' => 1e7, 'req' => true]]],
    'wages' => ['label' => 'Wage rates', 'fields' => [
        ['k' => 'line', 'label' => 'Line', 'type' => 'line'], ['k' => 'perHour', 'label' => 'Wage ₹ / man-hour', 'type' => 'num', 'max' => 1e5, 'req' => true],
        ['k' => 'otPerHour', 'label' => 'OT ₹ / man-hour', 'type' => 'num', 'max' => 1e5]]],
    'bom' => ['label' => 'BOM child parts (poka-yoke)', 'fields' => [
        ['k' => 'model', 'label' => 'Model', 'type' => 'model', 'req' => true], ['k' => 'part', 'label' => 'Child part', 'type' => 'text', 'req' => true],
        ['k' => 'pattern', 'label' => 'Barcode starts with', 'type' => 'text']]],
    'limits' => ['label' => 'Test limits', 'fields' => [
        ['k' => 'model', 'label' => 'Model', 'type' => 'model'], ['k' => 'test', 'label' => 'Test', 'type' => 'select', 'opts' => KPI_TESTS, 'req' => true],
        ['k' => 'param', 'label' => 'Parameter', 'type' => 'text', 'req' => true], ['k' => 'min', 'label' => 'Min', 'type' => 'num', 'max' => 1e9],
        ['k' => 'max', 'label' => 'Max', 'type' => 'num', 'max' => 1e9], ['k' => 'unit', 'label' => 'Unit', 'type' => 'text']]],
];

function kpi_txt($v, int $max = 120): string
{
    $s = trim((string)preg_replace('/[\x00-\x1F\x7F<>]+/u', ' ', strip_tags((string)$v)));
    return mb_substr($s, 0, $max);
}

/** One value of a field (null = empty); throws InvalidArgumentException with the field's name when it is wrong. */
function kpi_value(array $f, $v)
{
    if ($v === null || (is_string($v) && trim($v) === '')) {
        if (!empty($f['req'])) throw new InvalidArgumentException($f['label'] . ' is needed');
        return null;
    }
    $t = $f['type'];
    if ($t === 'int' || $t === 'num' || $t === 'line') {
        if (!is_numeric($v)) throw new InvalidArgumentException($f['label'] . ' must be a number');
        $n = (float)$v; $max = (float)($f['max'] ?? ($t === 'line' ? KPI_LINE_MAX : 1e9));
        if ($n < ($t === 'line' ? 1 : 0) || $n > $max) throw new InvalidArgumentException($f['label'] . ' must be from ' . ($t === 'line' ? 1 : 0) . ' to ' . (0 + $max));
        return $t === 'num' ? round($n, 3) : (int)round($n);
    }
    if ($t === 'time') {
        $s = trim((string)$v);
        if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $s)) throw new InvalidArgumentException($f['label'] . ' must be a time HH:MM');
        return $s;
    }
    if ($t === 'date') {
        $s = trim((string)$v);
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $s)) throw new InvalidArgumentException($f['label'] . ' must be a date');
        return $s;
    }
    if ($t === 'select') {
        $s = trim((string)$v);
        if (!in_array($s, $f['opts'] ?? [], true)) throw new InvalidArgumentException($f['label'] . ' must be one of: ' . implode(', ', $f['opts'] ?? []));
        return $s;
    }
    return kpi_txt($v, $t === 'text' ? (int)($f['len'] ?? 200) : 120);   // text and the master / model pickers
}

/** A clean row of fields (entry or master); throws on a wrong value. */
function kpi_clean_fields(array $fields, array $in): array
{
    $row = [];
    foreach ($fields as $f) {
        $v = kpi_value($f, $in[$f['k']] ?? null);
        if ($v !== null) $row[$f['k']] = $v;
    }
    return $row;
}

/** A clean entry row of a collection (date, line and its fields). */
function kpi_clean_rec(string $coll, array $in): array
{
    if (!isset(KPI_COLLECTIONS[$coll])) throw new InvalidArgumentException('unknown entry list');
    $date = (string)($in['date'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) throw new InvalidArgumentException('Date is needed');
    $line = filter_var($in['line'] ?? null, FILTER_VALIDATE_INT);
    if ($line === false || $line < 1 || $line > KPI_LINE_MAX) throw new InvalidArgumentException('Line is needed');
    $row = ['date' => $date, 'line' => $line] + kpi_clean_fields(KPI_COLLECTIONS[$coll]['fields'], $in);
    // 28-12-2026 (plant: "agar woh delay hokar complete hoga to delay reason bhi bharna pade")
    if ($coll === 'pm' && $row['status'] === 'Done' && ($row['due'] ?? $date) < $date && ($row['delay'] ?? '') === '') throw new InvalidArgumentException('This PM is done after its planned day — write the reason of the delay');
    return $row;
}

/** The admin's setup, cleaned (ids, targets, masters, alias, entry rules). */
function kpi_setup_clean(array $s): array
{
    $kpis = [];
    foreach ((array)($s['kpis'] ?? []) as $id => $k) {
        if (!in_array((string)$id, KPI_IDS, true) || !is_array($k)) continue;
        $o = ['on' => !array_key_exists('on', $k) || !empty($k['on'])];
        if (isset($k['target']) && $k['target'] !== '' && is_numeric($k['target'])) $o['target'] = round((float)$k['target'], 3);
        $own = kpi_txt($k['owner'] ?? '', 60); if ($own !== '') $o['owner'] = $own;
        $kpis[(string)$id] = $o;
    }
    $masters = [];
    foreach (KPI_MASTERS as $name => $def) {
        $rows = [];
        foreach (array_slice((array)($s['masters'][$name] ?? []), 0, KPI_MASTER_MAX) as $r) {
            if (!is_array($r)) continue;
            try { $c = kpi_clean_fields($def['fields'], $r); } catch (InvalidArgumentException $e) { continue; }   // a stored row that no longer fits is left out
            if ($c) $rows[] = $c;
        }
        if ($rows) $masters[$name] = $rows;
    }
    return ['kpis' => $kpis, 'masters' => $masters, 'alias' => kpi_alias_clean($s['alias'] ?? []),
        'entry' => ['freeText' => !empty($s['entry']['freeText'])]]
        + (isset($s['by']) ? ['by' => kpi_txt($s['by'], 40), 'at' => kpi_txt($s['at'] ?? '', 20)] : []);
}

/** the setup as the screens get it: empty lists as {} (JSON objects), not [] */
function kpi_setup_out(array $s): array
{
    foreach (['kpis', 'masters', 'alias'] as $k) $s[$k] = (object)($s[$k] ?? []);
    return $s;
}

/** typed name → MES model (both trimmed, max 120, at most 3000) */
function kpi_alias_clean($a): array
{
    $out = [];
    foreach ((array)$a as $from => $to) {
        $f = kpi_txt($from, 120); $t = kpi_txt($to, 120);
        if ($f === '' || $t === '' || $f === $t) continue;
        $out[$f] = $t;
        if (count($out) >= 3000) break;
    }
    return $out;
}

/** The alias map with case- and space-free keys (how a written name is looked up). */
function kpi_alias_index(array $alias): array
{
    $ix = [];
    foreach ($alias as $f => $t) $ix[kpi_alias_key((string)$f)] = (string)$t;
    return $ix;
}

function kpi_alias_key(string $s): string { return strtoupper((string)preg_replace('/\s+/', ' ', trim($s))); }

/**
 * The rows of one OLE hour entry with their model names mapped (rework, rejects, losses, stops). A mapped row keeps the
 * written name in modelWritten, so the screens can still show it.
 */
function kpi_alias_entry(array $e, array $ix): array
{
    if (!$ix) return $e;
    foreach (['rework', 'rejects', 'losses', 'stops'] as $kind) {
        if (empty($e[$kind]) || !is_array($e[$kind])) continue;
        foreach ($e[$kind] as $i => $r) {
            if (!is_array($r) || !isset($r['model'])) continue;
            $k = kpi_alias_key((string)$r['model']);
            if ($k !== '' && isset($ix[$k]) && $ix[$k] !== $r['model']) { $e[$kind][$i]['modelWritten'] = $r['model']; $e[$kind][$i]['model'] = $ix[$k]; }
        }
    }
    return $e;
}

/** The KPI page whose login may fill a collection. */
function kpi_coll_page(string $coll): string { return (string)(KPI_COLLECTIONS[$coll]['page'] ?? ''); }
/** 08-12-2026: the work pages that fill the same entries (Maintenance system → kpimnt, Manpower system → kpiman) */
const KPI_WORK_PAGES = ['kpimnt' => 'mntsys', 'kpiman' => 'mpwsys'];

/**
 * 26-12-2026 (plant: "man/station edit nhi ho rha, ID se edit ka option do"): may a login with these pages fill a collection —
 * the KPI page of the collection or its work page; the people per station also with the page Man / Station (or Manpower,
 * which shows it). Before, a login given the Man / Station page and the right to fill was still refused.
 */
const KPI_COLL_PAGES = ['deploy' => ['mpstation', 'mphub']];
function kpi_pages_fill(array $own, string $coll): bool
{
    $pg = kpi_coll_page($coll);
    $may = array_merge([$pg], isset(KPI_WORK_PAGES[$pg]) ? [KPI_WORK_PAGES[$pg]] : [], KPI_COLL_PAGES[$coll] ?? []);
    return (bool)array_intersect($may, $own);
}

/**
 * 26-12-2026 (plant: "sare ID ko access de do man station ka"): every management / line login fills Man / Station and edits the
 * stations of its own lines, whatever is ticked for it. Not the logins made for one job only: KPI only (full screen),
 * Budget only, CCM only. $pages = the login's own page list ([] = the pages of the Management view). Same rule on the
 * screen: utils/uiSettings.js msForLogin.
 */
const KPI_MS_NOT = ['kpionly'];
const KPI_MS_ONE_JOB = ['ccm', 'bddash', 'bdlive', 'bdpeople', 'bdrevs', 'bdmodel', 'bdrules', 'bdmis', 'budget', 'bdentry', 'maint', 'mntsys', 'mntsap'];   // 28-12-2026: maintenance logins too
function kpi_ms_login(string $role, array $pages): bool
{
    if ($role !== 'management') return false;
    if (!$pages) return true;
    return in_array('mpstation', $pages, true) && !in_array('kpionly', $pages, true)
        || (!array_intersect(KPI_MS_NOT, $pages) && (bool)array_diff($pages, KPI_MS_ONE_JOB));
}

/**
 * The station list after a login saved the stations of its own lines: the other lines' stations (and the ones for every
 * line) stay as they are. $lineOk(int line) says which lines are its own.
 */
function kpi_stations_merge(array $cur, array $rows, callable $lineOk): array
{
    if (!$rows) throw new InvalidArgumentException('No station in the list - nothing saved');
    foreach ($rows as $i => $r) {
        $l = (int)($r['line'] ?? 0);
        if ($l < 1) throw new InvalidArgumentException('Row ' . ($i + 1) . ': Line is needed');
        if (!$lineOk($l)) throw new InvalidArgumentException("This login cannot change the stations of Line $l");
    }
    $keep = array_values(array_filter($cur, fn($r) => (int)($r['line'] ?? 0) < 1 || !$lineOk((int)$r['line'])));
    return array_merge($keep, array_values($rows));
}

/** the people per station of a line-day in one save: a station already entered for that day (and shift) is changed, not added again */
function kpi_deploy_put(array $rows, array $list, string $today): array
{
    $key = fn($r) => ($r['date'] ?? '') . '|' . (int)($r['line'] ?? 0) . '|' . ($r['station'] ?? '') . '|' . ($r['shift'] ?? '');
    $ix = [];
    foreach ($rows as $id => $r) if (is_array($r)) $ix[$key($r)] = (string)$id;
    $last = null;
    foreach ($list as $r) {
        $id = $ix[$key($r)] ?? kpi_new_id();
        $last = ['id' => $id] + $r;
        $ix[$key($r)] = $id; $rows[$id] = $last;
    }
    return $last ? kpi_rows_put($rows, $last, $today) : $rows;
}

/** Saves one entry row (new when it has no id) into its collection; returns the saved row. */
function kpi_rows_put(array $rows, array $row, string $today): array
{
    // drop entries older than KPI_KEEP_DAYS, then the oldest beyond KPI_ROWS_MAX
    $cut = date('Y-m-d', strtotime($today . ' -' . KPI_KEEP_DAYS . ' days'));
    $rows = array_filter($rows, fn($r) => is_array($r) && (string)($r['date'] ?? '') >= $cut);
    $rows[$row['id']] = $row;
    if (count($rows) > KPI_ROWS_MAX) {
        uasort($rows, fn($a, $b) => strcmp((string)$a['date'] . (string)($a['at'] ?? ''), (string)$b['date'] . (string)($b['at'] ?? '')));
        $rows = array_slice($rows, count($rows) - KPI_ROWS_MAX, null, true);
    }
    return $rows;
}

function kpi_new_id(): string { return bin2hex(random_bytes(6)); }

/** The schema the screens build their forms from. */
function kpi_schema(): array
{
    $c = [];
    foreach (KPI_COLLECTIONS as $k => $d) $c[$k] = ['label' => $d['label'], 'page' => $d['page'], 'fields' => $d['fields']];
    $m = [];
    foreach (KPI_MASTERS as $k => $d) $m[$k] = ['label' => $d['label'], 'fields' => $d['fields']];
    return ['collections' => $c, 'masters' => $m, 'kpis' => KPI_IDS];
}
