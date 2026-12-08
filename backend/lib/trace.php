<?php
/**
 * trace.php (08-12-2026, plant: "flowchart aur database design ke hisaab se admin panel mein bana do — station scan,
 * traceability search, live line view, escalation matrix") — unit traceability of the assembly lines.
 *
 * Masters (small, edited by the admin) live in the app store 'trace_setup' (store_read / store_update, as every setting):
 *   stations   one row per MP of the layout: code, line, zone, mp, stage, seq, task, ct, mes, part, gen, test, requires, devices, on
 *   parts      child part rules (poka-yoke): model, part, pattern (prefixes "1MD,1VS" or a regex "/^SP\d+$/")
 *   labels     per model: MRP ₹, BEE star, capacity (MP50 / MP57 labels)
 *   esc        escalation matrix: type, level 1..3, afterMin, name, role, phone
 *   rules      strictParts (refuse a part without a rule), strictPlan (refuse a model not in today's plan), ngRepeat (n NG in 60 min → andon),
 *              stopAtPlan (08-12-2026: refuse a QR / barcode once the model's plan qty of the day is made)
 *
 * The sub-assembly plan (08-12-2026, plant: "sub assy ka alag plan, supervisor update kare, uske according chale") lives in the
 * store 'trace_plan': plans[date][line][CP|CT|BASE|TUB] = [{model, code, plan}] — entered by the supervisor. A QR station
 * offers the models of its kind's plan; a kind without its own plan follows the Assembly plan of the line (models merged).
 *
 * Unit data (many rows a day) live in their own SQLite file backend/data/trace/trace.sqlite — the software's own file;
 * a line database or the plant SQL Server is never written:
 *   tr_unit    one row per QR: sub-assembly (CP / CT / BASE / TUB) or machine (MAIN, born at the Tub + Base marriage)
 *   tr_part    every child part QR accepted (unique — a second scan of the same QR is refused)
 *   tr_event   every scan / result / label / rework step (the history shown by the search)
 *   tr_result  last result of a unit at a station (interlocks: a station needs the stations before it OK)
 *   tr_ng      every NG with defect, open until the rework closes it
 *   tr_andon   andon calls (operator or automatic), escalated by the matrix
 *   tr_seq     running numbers of the generated serials
 */
declare(strict_types=1);
require_once __DIR__ . '/store.php';
require_once __DIR__ . '/clock.php';

const TR_ZONES = ['CP', 'CT', 'BASE', 'TUB', 'MAIN', 'RW'];
const TR_MES = ['NONE', 'QR_GEN', 'SCAN', 'MARRY', 'TEST', 'AUTO', 'REWORK', 'LABEL', 'PACK'];
const TR_KINDS = ['CP', 'CT', 'BASE', 'TUB'];
const TR_PARTS = ['SPIN_TIMER', 'WASH_TIMER', 'SPIN_MOTOR', 'WASH_MOTOR', 'CAPACITOR', 'GEAR_BOX', 'MODEL'];
const TR_TESTS = ['CONT', 'QC', 'HVIR1', 'LQC', 'HVIR2', 'FT', 'VIS', 'FI_F', 'FI_R'];
const TR_ANDON = ['Production', 'Quality', 'Maintenance', 'Material'];
const TR_DEPTS = ['Production Assy', 'Moulding QA', 'Moulding Production', 'Supplier', 'Purchase', 'Moulding Store', 'Kitting Store', 'Maintenance', 'Sub Assy'];
const TR_DTYPES = ['Part', 'Process', 'Sub Assy', 'Moulding', 'Printing'];

function tr_txt($v, int $n = 80): string { return mb_substr(trim((string)preg_replace('/[\x00-\x1F\x7F<>]+/u', ' ', (string)$v)), 0, $n); }
function tr_code($v): string { return mb_substr(strtoupper(trim((string)preg_replace('/[\x00-\x1F\x7F<>\s]+/u', '', (string)$v))), 0, 80); }
function tr_now(): string { return function_exists('ems_now') ? ems_now() : date('Y-m-d H:i:s'); }
function tr_today(): string { return substr(tr_now(), 0, 10); }

/* ─────────────────────────── masters ─────────────────────────── */

/**
 * The stations of the Line 2 layout (C8 ground floor, MES revised layout) — the starting list; the admin changes it and
 * copies it to the other lines. [zone, mp, stage, task, ct, mes, part|gen|test, requires]
 */
function tr_layout_rows(): array
{
    $S = [];
    $add = function (string $z, string $stage, array $rows) use (&$S) { foreach ($rows as $r) { $S[] = array_merge([$z, $stage], array_pad($r, 6, null)); } };
    $add('CP', 'CP sub-assembly', [
        ['MP1', 'Pick CP, inlet pipe, paste sticker · select model, generate Model QR', 15, 'QR_GEN', 'CP'],
        ['MP2', 'Pick and place spin & wash timer, drain selector', 8, 'SCAN', 'SPIN_TIMER'],
        ['MP3', 'Screwing spin & wash timer, drain selector', 14, 'SCAN', 'WASH_TIMER'],
        ['MP4', 'Pick & place buzzer, paste sticker', 14, 'NONE'], ['MP5', 'Unfold spin timer wire, attach thimble', 13, 'NONE'],
        ['MP6', 'Water selector & holder, drain belt · scan model, spin & wash timer', 10, 'SCAN', 'MODEL'],
        ['MP7', 'Fix CP and timer plate, screwing', 26, 'NONE'], ['MP8', 'Fix CP and timer plate, screwing (parallel)', 26, 'NONE'],
        ['MP9', 'Attach knob in CP', 12, 'NONE'], ['MP10', 'Checking and inspection · final quality test OK / NG', 10, 'TEST', 'QC'],
        ['MP11', 'Trolley feeding', 7, 'NONE']]);
    $add('CT', 'CT sub-assembly', [
        ['MP1', 'Unwrap CT, place on conveyor · generate Control Table QR', 10, 'QR_GEN', 'CT'],
        ['MP2', 'Mid cover, paste sticker', 11, 'NONE'], ['MP3', 'Water channel under CT', 15, 'NONE'], ['MP4', 'Inspection & deflashing', 7, 'NONE'],
        ['MP5', 'Attach damper & screwing', 12, 'NONE'], ['MP6', 'Spin & wash lid, tape on CT', 8, 'NONE'], ['MP7', 'Damper, spin & wash lid', 14, 'NONE'],
        ['MP8', 'Screwing on damper', 9, 'NONE'], ['MP9', 'Spring with lid damper', 7, 'NONE'], ['MP10', 'Safety switch, cover, brake belt, screwing', 7, 'NONE'],
        ['MP11', 'Inspection · final quality test OK / NG', 11, 'TEST', 'QC'], ['MP12', 'Grease on spring, trolley feeding', 6, 'NONE']]);
    $add('BASE', 'Base sub-assembly', [
        ['MP6', 'Flip bottom, fit capacitor & damper · generate Base QR, scan capacitor', 10, 'QR_GEN', 'BASE'],
        ['MP7', 'Place spin motor · scan spin motor QR', 12, 'SCAN', 'SPIN_MOTOR'], ['MP8', 'Screwing', 14, 'NONE'], ['MP9', 'Brake plate place & screwing', 10, 'NONE'],
        ['MP10', 'Rubber damper & wash motor · scan wash motor QR', 13, 'SCAN', 'WASH_MOTOR'], ['MP11', 'Bolt in motor, sticker on wash motor', 12, 'NONE'],
        ['MP12', 'Wash motor fastening', 13, 'NONE'], ['MP13', 'Joint shaft & motor pulley', 12, 'NONE'], ['MP14', 'Loctite, fix motor pulley', 12, 'NONE'],
        ['MP15', 'Continuity testing · quality test OK / NG', 12, 'TEST', 'QC']]);
    $add('TUB', 'Tub sub-assembly', [
        ['MP5', 'Flip tub, overflow board, cascade insert · generate Tub QR', 14, 'QR_GEN', 'TUB'],
        ['MP6', 'Cascade assembly', 10, 'NONE'], ['MP7', 'Cascade assembly', 10, 'NONE'], ['MP8', 'Screwing cascade', 10, 'NONE'],
        ['MP9', 'Anabond on pipe, overflow board, flip tub', 13, 'NONE'], ['MP10', 'Gear box rubber, anabond · scan Tub + Gear box QR', 10, 'SCAN', 'GEAR_BOX'],
        ['MP11', 'Gear box screwing', 10, 'NONE'], ['MP12', 'D.V. assembly', 12, 'NONE']]);
    $add('MAIN', 'Tub + Base marriage', [
        ['MP1', 'Seal rubber, flip part, move to other conveyor', 13, 'NONE'],
        ['MP2', 'Tub-base fixing · scan Tub + Base QR and marry', 12, 'MARRY', 'TUB+BASE'],
        ['MP3', 'Tub-base screwing', 12, 'NONE'], ['AUTO0', 'Machine flipping, place on pallet conveyor', 17, 'NONE']]);
    $add('MAIN', 'Main assembly', [
        ['MP4', 'Install V-belt & vinyl wire', 12, 'NONE'], ['MP5', 'Install magic filter', 12, 'NONE'], ['MP6', 'Spin tub placing', 8, 'NONE'],
        ['MP7', 'Quality check', 12, 'NONE'], ['MP8', 'Tighten motor pulley & joint shaft', 10, 'NONE'], ['MP9', 'Pulsator assembly', 12, 'NONE'],
        ['MP10', 'Placing control on trolley', 10, 'NONE'], ['MP11', 'Placing control table · scan Tub + CT QR and marry', 12, 'MARRY', 'CT'],
        ['MP12', 'Fix the control table', 14, 'NONE'], ['MP13', 'Screwing on control table', 15, 'NONE'],
        ['MP14', 'Control panel placing · scan CT + CP QR and marry', 10, 'MARRY', 'CP'],
        ['MP15', 'Control panel fixing', 8, 'NONE'], ['MP16', 'Screwing control panel', 6, 'NONE'], ['MP17', 'Control table screwing', 12, 'NONE'],
        ['MP18', 'Power cord & drain belt fitment', 12, 'NONE']]);
    $add('MAIN', 'Wiring', [
        ['MP19', 'Wiring & brake belt (1 of 3)', 13.3, 'NONE'], ['MP20', 'Wiring & brake belt (2 of 3)', 13.3, 'NONE'], ['MP21', 'Wiring & brake belt (3 of 3)', 13.3, 'NONE'],
        ['MP22', 'Fuse wire twisting', 11, 'NONE'], ['MP23', 'Wire capping & crimping', 18, 'NONE'], ['MP24', 'Wire capping & crimping', 18, 'NONE'],
        ['MP25', 'Wire taping & vinyl wire', 16, 'NONE'], ['MP26', 'Polybag & taping', 16, 'NONE'],
        ['MP27', 'HVIR 1 · scan CP QR, HV / IR test, save', 20, 'TEST', 'HVIR1', ['MAIN-MP14']]]);
    $add('MAIN', 'Water filling + LQC', [
        ['MP28', 'Drain pipe', 9, 'NONE'], ['MP29', 'Water filling, screw cap on CT', 17, 'NONE'],
        ['MP30', 'Visual leakage testing, OK sticker · LQC OK / NG', 11, 'TEST', 'LQC', ['MAIN-MP27']], ['MP31', 'Vacuum suction', 13, 'NONE']]);
    $add('MAIN', 'HVIR 2 + functional test', [
        ['MP32', 'HVIR 2 · scan CP QR, HV / IR test, save', 20, 'TEST', 'HVIR2', ['MAIN-MP30']],
        ['MP33', 'Functional test OK / NG', 20, 'TEST', 'FT', ['MAIN-MP32']], ['MP34', 'Functional test OK / NG', 20, 'TEST', 'FT', ['MAIN-MP32']],
        ['MP35', 'Functional test', 12, 'NONE'], ['AUTO1', 'Transfer unit · scan CP QR, rework units go to the rework line', 0, 'AUTO']]);
    $add('RW', 'Rework return line', [['MP37', 'Rework · scan CP QR, enter rework data', 0, 'REWORK']]);
    $add('MAIN', 'Back cover + cleaning', [
        ['MP36', 'Back cover fitment', 11, 'NONE'], ['MP38', 'BEE label & warranty sticker', 18, 'NONE'], ['MP39', 'Back cover screwing', 18, 'NONE'],
        ['MP40', 'Front sticker', 12, 'NONE'], ['MP41', 'Control table screwing', 8, 'NONE'],
        ['MP42', 'Visual check · NG entry', 6, 'TEST', 'VIS'], ['MP43', 'Vacuum suction, power cord taping', 14, 'NONE'],
        ['MP44', 'Fitment & part checking', 12, 'NONE'], ['MP45', 'Water cleaning by cloth', 8, 'NONE'],
        ['MP46', '"Do not connect hot water" sticker, wash lid insert', 10, 'NONE'], ['MP47', 'Spin EPS insert, mid cover taping', 7, 'NONE']]);
    $add('MAIN', 'Final inspection + labels', [
        ['MP48', 'Inspection front · NG entry', 10, 'TEST', 'FI_F'], ['MP49', 'Inspection rear · NG entry', 13, 'TEST', 'FI_R'],
        ['MP50', 'Accessories bag, serial sticker · BEE + silver label, XML', 10, 'LABEL', null, ['MAIN-MP27', 'MAIN-MP30', 'MAIN-MP32', 'MAIN-MP33|MAIN-MP34', 'MAIN-MP48', 'MAIN-MP49']],
        ['AUTO2', 'Lift to roller conveyor · scan CP QR, rework units go to the rework line', 15, 'AUTO']]);
    $add('MAIN', 'Packing', [
        ['MP51', 'Bottom EPS placement', 15, 'NONE'], ['MP52', 'QR sticker pasting, wash lid fix', 10, 'NONE'], ['MP53', 'Scanning & sticker printing', 10, 'NONE'],
        ['MP54', 'Polybag', 8, 'NONE'], ['MP55', 'QR & serial number scan', 14, 'NONE'], ['MP56', 'Carton place', 12, 'NONE'],
        ['MP57', 'Final QR & MRP · scan BEE label + serial, print MRP', 12, 'PACK', null, ['MAIN-MP50']],
        ['MP58', 'Top EPS place', 11, 'NONE'], ['MP59', 'Taping', 12, 'NONE'], ['MP60', 'Strapping', 10, 'NONE']]);
    return $S;
}

/** The layout as station rows of one line. */
function tr_layout_stations(int $line): array
{
    $out = []; $seq = 0;
    foreach (tr_layout_rows() as $r) {
        [$z, $stage, $mp, $task, $ct, $mes, $x, $req] = $r;
        $seq += 10;
        $out[] = tr_station_clean(['line' => $line, 'zone' => $z, 'mp' => $mp, 'stage' => $stage, 'seq' => $seq, 'task' => $task, 'ct' => $ct, 'mes' => $mes,
            'part' => $mes === 'SCAN' ? $x : ($mes === 'MARRY' ? $x : ''), 'gen' => $mes === 'QR_GEN' ? $x : '', 'test' => $mes === 'TEST' ? $x : '',
            'requires' => $req ?? [], 'devices' => tr_default_devices($mes, $z), 'on' => true]);
    }
    return $out;
}

function tr_default_devices(string $mes, string $zone = 'MAIN'): array
{
    if ($mes === 'TEST' && in_array($zone, TR_KINDS, true)) return ['Touch monitor', 'Scanner', 'Printer', 'Lamp'];   // sub-assembly QC prints the OK sticker
    return match ($mes) {
        'QR_GEN' => ['Monitor', 'Scanner', 'Printer', 'Lamp'], 'SCAN', 'MARRY', 'AUTO' => ['Monitor', 'Scanner', 'Lamp'],
        'TEST' => ['Touch monitor', 'Scanner', 'Lamp', 'Buzzer'], 'REWORK' => ['Touch monitor', 'Scanner'],
        'LABEL' => ['Monitor', 'Scanner', 'BEE printer', 'Silver printer', 'Lamp', 'Buzzer'], 'PACK' => ['Monitor', 'Auto scanner', 'Scanner', 'MRP printer', 'Lamp', 'Buzzer'],
        default => [],
    };
}

/** One station row, cleaned; throws on a row that cannot be a station. */
function tr_station_clean(array $r): array
{
    $line = (int)($r['line'] ?? 0); if ($line < 1 || $line > 20) throw new InvalidArgumentException('Line must be 1 … 20');
    $zone = strtoupper(tr_txt($r['zone'] ?? '', 6)); if (!in_array($zone, TR_ZONES, true)) throw new InvalidArgumentException('Zone must be one of ' . implode(', ', TR_ZONES));
    $mp = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)($r['mp'] ?? ''))); if ($mp === '' || strlen($mp) > 8) throw new InvalidArgumentException('MP no. is needed (up to 8 letters / digits)');
    $mes = strtoupper(tr_txt($r['mes'] ?? 'NONE', 8)); if (!in_array($mes, TR_MES, true)) throw new InvalidArgumentException('MES step must be one of ' . implode(', ', TR_MES));
    $part = strtoupper(tr_txt($r['part'] ?? '', 20)); $gen = strtoupper(tr_txt($r['gen'] ?? '', 6)); $test = strtoupper(tr_txt($r['test'] ?? '', 6));
    if ($mes === 'SCAN' && !in_array($part, TR_PARTS, true)) throw new InvalidArgumentException("$zone-$mp: a scan station needs the part it scans (" . implode(', ', TR_PARTS) . ')');
    if ($mes === 'MARRY' && !in_array($part, ['TUB+BASE', 'CT', 'CP'], true)) throw new InvalidArgumentException("$zone-$mp: a marriage station needs what it marries (TUB+BASE, CT or CP)");
    if ($mes === 'QR_GEN' && !in_array($gen, TR_KINDS, true)) throw new InvalidArgumentException("$zone-$mp: a QR station needs the kind of QR (" . implode(', ', TR_KINDS) . ')');
    if ($mes === 'TEST' && !in_array($test, TR_TESTS, true)) throw new InvalidArgumentException("$zone-$mp: a test station needs its test (" . implode(', ', TR_TESTS) . ')');
    $req = [];
    foreach ((array)($r['requires'] ?? []) as $q) { $q = strtoupper(preg_replace('/[^A-Za-z0-9|\-]/', '', (string)$q)); if ($q !== '' && !in_array($q, $req, true) && count($req) < 12) $req[] = $q; }
    $dev = [];
    foreach ((array)($r['devices'] ?? []) as $d) { $d = tr_txt($d, 24); if ($d !== '' && !in_array($d, $dev, true) && count($dev) < 10) $dev[] = $d; }
    $ct = is_numeric($r['ct'] ?? null) ? max(0, min(3600, round((float)$r['ct'], 1))) : 0;
    return ['code' => "$zone-$mp", 'line' => $line, 'zone' => $zone, 'mp' => $mp, 'stage' => tr_txt($r['stage'] ?? '', 40), 'seq' => (int)($r['seq'] ?? 0),
        'task' => tr_txt($r['task'] ?? '', 120), 'ct' => $ct, 'mes' => $mes,
        'part' => in_array($mes, ['SCAN', 'MARRY'], true) ? $part : '', 'gen' => $mes === 'QR_GEN' ? $gen : '', 'test' => $mes === 'TEST' ? $test : '',
        'requires' => $req, 'devices' => $dev, 'on' => !array_key_exists('on', $r) || !empty($r['on'])];
}

function tr_part_rule_clean(array $r): array
{
    $model = tr_txt($r['model'] ?? '', 60); $part = strtoupper(tr_txt($r['part'] ?? '', 20)); $pat = tr_txt($r['pattern'] ?? '', 200);
    if ($model === '') throw new InvalidArgumentException('Model is needed');
    if (!in_array($part, TR_PARTS, true)) throw new InvalidArgumentException('Part must be one of ' . implode(', ', TR_PARTS));
    if ($pat === '') throw new InvalidArgumentException('Pattern is needed (prefixes like 1MD,1VS or a regex /…/)');
    if ($pat[0] === '/' && @preg_match($pat, '') === false) throw new InvalidArgumentException("Pattern $pat is not a valid regex");
    return ['model' => $model, 'part' => $part, 'pattern' => $pat, 'partNo' => tr_txt($r['partNo'] ?? '', 40)];
}

function tr_label_clean(array $r): array
{
    $model = tr_txt($r['model'] ?? '', 60); if ($model === '') throw new InvalidArgumentException('Model is needed');
    $mrp = is_numeric($r['mrp'] ?? null) ? max(0, min(1e7, round((float)$r['mrp'], 2))) : null;
    return ['model' => $model, 'mrp' => $mrp, 'bee' => tr_txt($r['bee'] ?? '', 20), 'capacity' => tr_txt($r['capacity'] ?? '', 20)];
}

function tr_esc_clean(array $r): array
{
    $type = tr_txt($r['type'] ?? '', 20); if (!in_array($type, TR_ANDON, true)) throw new InvalidArgumentException('Type must be one of ' . implode(', ', TR_ANDON));
    $lv = (int)($r['level'] ?? 0); if ($lv < 1 || $lv > 4) throw new InvalidArgumentException('Level must be 1 … 4');
    $name = tr_txt($r['name'] ?? '', 40); if ($name === '') throw new InvalidArgumentException('Name is needed');
    $line = (int)($r['line'] ?? 0);
    return ['type' => $type, 'level' => $lv, 'afterMin' => max(0, min(1440, (int)($r['afterMin'] ?? 0))), 'name' => $name,
        'role' => tr_txt($r['role'] ?? '', 40), 'phone' => preg_replace('/[^0-9+ \-]/', '', (string)($r['phone'] ?? '')), 'line' => $line >= 1 && $line <= 20 ? $line : 0];
}

/** The escalation matrix the plant starts with (names to be filled by the admin). */
function tr_esc_default(): array
{
    $o = [];
    foreach (TR_ANDON as $t) foreach ([[1, 0, 'Line supervisor'], [2, 10, 'Section / department head'], [3, 30, 'Plant head']] as [$lv, $m, $role])
        $o[] = ['type' => $t, 'level' => $lv, 'afterMin' => $m, 'name' => $role, 'role' => $t === 'Production' ? $role : "$t · $role", 'phone' => '', 'line' => 0];
    return $o;
}

function tr_rules_clean($r): array
{
    $r = is_array($r) ? $r : [];
    return ['strictParts' => !empty($r['strictParts']), 'strictPlan' => !empty($r['strictPlan']), 'stopAtPlan' => !empty($r['stopAtPlan']),
        'ngRepeat' => is_numeric($r['ngRepeat'] ?? null) ? max(0, min(50, (int)$r['ngRepeat'])) : 3,
        'fgPrefix' => tr_code($r['fgPrefix'] ?? '') ?: ''];
}

/** The setup as saved; a line without stations gets the layout (Line 2) the first time it is read. */
function tr_setup(): array
{
    $s = store_read('trace_setup', []);
    $st = [];
    foreach ((array)($s['stations'] ?? []) as $r) { try { $st[] = tr_station_clean((array)$r); } catch (Throwable $e) { /* a bad row is left out */ } }
    if (!$st) $st = tr_layout_stations(2);
    usort($st, fn($a, $b) => [$a['line'], $a['seq'], $a['code']] <=> [$b['line'], $b['seq'], $b['code']]);
    $clean = function ($rows, $fn) { $o = []; foreach ((array)$rows as $r) { try { $o[] = $fn((array)$r); } catch (Throwable $e) { } } return $o; };
    return ['stations' => $st, 'parts' => $clean($s['parts'] ?? [], 'tr_part_rule_clean'), 'labels' => $clean($s['labels'] ?? [], 'tr_label_clean'),
        'esc' => isset($s['esc']) ? $clean($s['esc'], 'tr_esc_clean') : tr_esc_default(), 'rules' => tr_rules_clean($s['rules'] ?? [])];
}

function tr_station(array $setup, int $line, string $code): ?array
{
    foreach ($setup['stations'] as $s) if ($s['line'] === $line && $s['code'] === strtoupper($code)) return $s;
    return null;
}

/* ─────────────────────────── database ─────────────────────────── */

function tr_db_file(): string { return $GLOBALS['EMS_TRACE_DB'] ?? (store_dir() . '/trace/trace.sqlite'); }

function tr_db(): PDO
{
    static $db = [];
    $f = tr_db_file();
    if (isset($db[$f])) return $db[$f];
    if (!extension_loaded('pdo_sqlite')) throw new RuntimeException('pdo_sqlite is not loaded in PHP — the traceability file cannot be opened.');
    if ($f !== ':memory:' && !is_dir(dirname($f))) @mkdir(dirname($f), 0775, true);
    $a = new PDO('sqlite:' . $f, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    $a->exec('PRAGMA busy_timeout = 8000');
    if ($f !== ':memory:') { $a->exec('PRAGMA journal_mode = WAL'); $a->exec('PRAGMA synchronous = NORMAL'); }
    $a->exec('PRAGMA foreign_keys = ON');
    tr_tables($a);
    return $db[$f] = $a;
}

function tr_tables(PDO $a): void
{
    $a->exec('CREATE TABLE IF NOT EXISTS tr_unit (serial TEXT PRIMARY KEY, kind TEXT NOT NULL, line INTEGER NOT NULL, model TEXT NOT NULL, code TEXT,
        born_station TEXT, born_at TEXT NOT NULL, status TEXT NOT NULL, qc TEXT NOT NULL DEFAULT \'PENDING\', parent TEXT,
        tub TEXT, base TEXT, ct TEXT, cp TEXT, fg_serial TEXT UNIQUE, bee TEXT UNIQUE, carton TEXT, mrp REAL,
        last_station TEXT, last_at TEXT, fg_at TEXT)');
    $a->exec('CREATE INDEX IF NOT EXISTS ix_unit_line ON tr_unit (line, kind, born_at)');
    $a->exec('CREATE INDEX IF NOT EXISTS ix_unit_parent ON tr_unit (parent)');
    $a->exec('CREATE INDEX IF NOT EXISTS ix_unit_last ON tr_unit (line, status, last_station)');
    $a->exec('CREATE TABLE IF NOT EXISTS tr_part (part_qr TEXT PRIMARY KEY, serial TEXT NOT NULL, part TEXT NOT NULL, station TEXT NOT NULL, at TEXT NOT NULL, ruled INTEGER NOT NULL DEFAULT 1)');
    $a->exec('CREATE INDEX IF NOT EXISTS ix_part_serial ON tr_part (serial)');
    $a->exec('CREATE TABLE IF NOT EXISTS tr_event (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, line INTEGER NOT NULL, station TEXT NOT NULL,
        serial TEXT, kind TEXT NOT NULL, result TEXT NOT NULL, info TEXT, operator TEXT, in_at TEXT)');
    $a->exec('CREATE INDEX IF NOT EXISTS ix_event_serial ON tr_event (serial, id)');
    $a->exec('CREATE INDEX IF NOT EXISTS ix_event_day ON tr_event (line, at)');
    $a->exec('CREATE TABLE IF NOT EXISTS tr_result (serial TEXT NOT NULL, station TEXT NOT NULL, result TEXT NOT NULL, attempts INTEGER NOT NULL, first_result TEXT NOT NULL,
        at TEXT NOT NULL, PRIMARY KEY (serial, station))');
    $a->exec('CREATE TABLE IF NOT EXISTS tr_ng (id INTEGER PRIMARY KEY AUTOINCREMENT, serial TEXT NOT NULL, line INTEGER NOT NULL, station TEXT NOT NULL, at TEXT NOT NULL,
        dept TEXT, dtype TEXT, defect TEXT NOT NULL, remark TEXT, operator TEXT, closed_at TEXT, action TEXT, closed_by TEXT, result TEXT)');
    $a->exec('CREATE INDEX IF NOT EXISTS ix_ng_serial ON tr_ng (serial, closed_at)');
    $a->exec('CREATE INDEX IF NOT EXISTS ix_ng_day ON tr_ng (line, at)');
    $a->exec('CREATE TABLE IF NOT EXISTS tr_andon (id INTEGER PRIMARY KEY AUTOINCREMENT, line INTEGER NOT NULL, station TEXT NOT NULL, type TEXT NOT NULL, note TEXT,
        opened_at TEXT NOT NULL, opened_by TEXT, auto INTEGER NOT NULL DEFAULT 0, ack_at TEXT, ack_by TEXT, closed_at TEXT, closed_by TEXT)');
    $a->exec('CREATE INDEX IF NOT EXISTS ix_andon_open ON tr_andon (line, closed_at)');
    $a->exec('CREATE TABLE IF NOT EXISTS tr_seq (k TEXT PRIMARY KEY, n INTEGER NOT NULL)');
}

/** Runs $fn inside one write transaction (all or nothing). */
function tr_tx(callable $fn)
{
    $a = tr_db();
    $a->exec('BEGIN IMMEDIATE');
    try { $r = $fn($a); $a->exec('COMMIT'); return $r; }
    catch (Throwable $e) { try { $a->exec('ROLLBACK'); } catch (Throwable $x) { } throw $e; }
}

function tr_q(PDO $a, string $sql, array $p = []): array { $s = $a->prepare($sql); $s->execute($p); return $s->fetchAll(); }
function tr_one(PDO $a, string $sql, array $p = []): ?array { $s = $a->prepare($sql); $s->execute($p); $r = $s->fetch(); return $r ?: null; }
function tr_x(PDO $a, string $sql, array $p = []): void { $a->prepare($sql)->execute($p); }

function tr_next(PDO $a, string $k): int
{
    $r = tr_one($a, 'SELECT n FROM tr_seq WHERE k = ?', [$k]);
    $n = ($r ? (int)$r['n'] : 0) + 1;
    tr_x($a, $r ? 'UPDATE tr_seq SET n = ? WHERE k = ?' : 'INSERT INTO tr_seq (n, k) VALUES (?, ?)', [$n, $k]);
    return $n;
}

function tr_event(PDO $a, int $line, string $station, ?string $serial, string $kind, string $result, array $info = [], string $op = '', ?string $inAt = null): void
{
    tr_x($a, 'INSERT INTO tr_event (at, line, station, serial, kind, result, info, operator, in_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [tr_now(), $line, $station, $serial, $kind, $result, $info ? json_encode($info, JSON_UNESCAPED_UNICODE) : null, $op, $inAt]);
    if ($serial !== null && $result !== 'REFUSED') tr_x($a, 'UPDATE tr_unit SET last_station = ?, last_at = ? WHERE serial = ?', [$station, tr_now(), $serial]);
}

function tr_result(PDO $a, string $serial, string $station, string $res): void
{
    $o = tr_one($a, 'SELECT attempts FROM tr_result WHERE serial = ? AND station = ?', [$serial, $station]);
    if ($o) tr_x($a, 'UPDATE tr_result SET result = ?, attempts = ?, at = ? WHERE serial = ? AND station = ?', [$res, (int)$o['attempts'] + 1, tr_now(), $serial, $station]);
    else tr_x($a, 'INSERT INTO tr_result (serial, station, result, attempts, first_result, at) VALUES (?, ?, ?, 1, ?, ?)', [$serial, $station, $res, $res, tr_now()]);
}

/** A refusal shown at the station (red lamp + buzzer) and written in the history. */
final class TrRefused extends RuntimeException
{
    public string $why;
    public function __construct(string $msg, string $why = 'REFUSED') { parent::__construct($msg); $this->why = $why; }
}

function tr_unit(PDO $a, string $code): ?array
{
    $code = tr_code($code);
    if ($code === '') return null;
    return tr_one($a, 'SELECT * FROM tr_unit WHERE serial = ? OR fg_serial = ? OR bee = ?', [$code, $code, $code]);
}

/** The machine a scanned code belongs to (a child QR of a married machine → the machine), else the unit itself. */
function tr_resolve(PDO $a, string $code): ?array
{
    $u = tr_unit($a, $code);
    if ($u && $u['parent']) return tr_one($a, 'SELECT * FROM tr_unit WHERE serial = ?', [$u['parent']]) ?: $u;
    return $u;
}

/** today's Assembly plan rows of a line (ole_plan store) */
function tr_plan_rows(int $line, ?string $date = null): array
{
    $p = store_read('ole_plan', ['plans' => []])['plans'][$date ?? tr_today()] ?? null;
    $o = [];
    foreach ((array)($p['rows'] ?? []) as $r) if ((int)($r['line'] ?? 0) === $line) $o[] = ['model' => (string)($r['model'] ?? ''), 'code' => (string)($r['code'] ?? ''), 'customer' => (string)($r['customer'] ?? ''), 'plan' => (int)($r['plan'] ?? 0)];
    return $o;
}

/** 08-12-2026: the Assembly plan of a line with one row per model (a model in two segments / customers: plans added) */
function tr_plan_merged(int $line, ?string $date = null): array
{
    $o = [];
    foreach (tr_plan_rows($line, $date) as $r) {
        $k = strtoupper($r['model']);
        if (!isset($o[$k])) $o[$k] = $r; else { $o[$k]['plan'] += $r['plan']; if ($r['customer'] !== '' && stripos($o[$k]['customer'], $r['customer']) === false) $o[$k]['customer'] = trim($o[$k]['customer'] . ', ' . $r['customer'], ', '); }
    }
    return array_values($o);
}

/** one kind's sub-assembly plan rows as typed by the supervisor: one row per model, plan 1 … 9999, at most 100 rows */
function tr_subplan_clean($rows): array
{
    $o = [];
    foreach ((array)$rows as $r) {
        $r = (array)$r;
        $model = tr_txt($r['model'] ?? '', 60);
        if ($model === '') continue;
        $plan = (int)($r['plan'] ?? 0);
        if ($plan < 0 || $plan > 9999) throw new InvalidArgumentException("$model: plan must be 0 … 9999");
        $k = strtoupper($model);
        if (isset($o[$k])) throw new InvalidArgumentException("$model is twice in the plan");
        $o[$k] = ['model' => $model, 'code' => tr_txt($r['code'] ?? '', 40), 'plan' => $plan];
        if (count($o) > 100) throw new InvalidArgumentException('At most 100 models in one plan');
    }
    return array_values($o);
}

/** the sub-assembly plans of a line-day as saved: [kind => rows] (+ by / at) */
function tr_subplan_get(int $line, string $date): array
{
    $p = store_read('trace_plan', ['plans' => []])['plans'][$date][(string)$line] ?? [];
    $o = [];
    foreach (TR_KINDS as $k) if (isset($p[$k]) && is_array($p[$k])) $o[$k] = array_values($p[$k]);
    return ['kinds' => $o, 'by' => (string)($p['by'] ?? ''), 'at' => (string)($p['at'] ?? '')];
}

/** saves the sub-assembly plans of a line-day (only the kinds sent are replaced; an empty list removes that kind's plan) */
function tr_subplan_save(int $line, string $date, array $kinds, string $by): array
{
    $clean = [];
    foreach ($kinds as $k => $rows) {
        $k = strtoupper((string)$k);
        if (!in_array($k, TR_KINDS, true)) throw new InvalidArgumentException("Unknown sub-assembly $k");
        $clean[$k] = tr_subplan_clean($rows);
    }
    store_update('trace_plan', function (array $d) use ($line, $date, $clean, $by) {
        $pl = $d['plans'] ?? [];
        $cur = $pl[$date][(string)$line] ?? [];
        foreach ($clean as $k => $rows) { if ($rows) $cur[$k] = $rows; else unset($cur[$k]); }
        $cur['by'] = $by; $cur['at'] = tr_now();
        $pl[$date][(string)$line] = $cur;
        ksort($pl);
        if (count($pl) > 120) $pl = array_slice($pl, -120, null, true);   // about four months kept
        return ['plans' => $pl];
    }, ['plans' => []]);
    return tr_subplan_get($line, $date);
}

/** the plan a QR station of `kind` works to: its own sub-assembly plan, else the line's Assembly plan (src says which) */
function tr_gen_plan(int $line, string $kind, ?string $date = null): array
{
    $date = $date ?? tr_today();
    $own = tr_subplan_get($line, $date)['kinds'][$kind] ?? [];
    if ($own) return ['src' => 'sub', 'rows' => array_map(fn($r) => $r + ['customer' => ''], $own)];
    return ['src' => 'assembly', 'rows' => tr_plan_merged($line, $date)];
}

function tr_part_ok(string $qr, string $pattern): bool
{
    if ($pattern !== '' && $pattern[0] === '/') return (bool)@preg_match($pattern, $qr);
    foreach (preg_split('/\s*,\s*/', strtoupper($pattern)) as $p) if ($p !== '' && str_starts_with($qr, $p)) return true;
    return false;
}

/**
 * The interlock: every station in $req (a|b = either) was done for the unit. Strict (label, pack, marriage): its last
 * result must be OK and no NG may be open. Not strict (tests on the line — an NG unit runs on to the rework exit):
 * only "done" is needed; an earlier NG is returned as a warning.
 */
function tr_check_requires(PDO $a, array $setup, int $line, string $serial, array $req, bool $strict = true): array
{
    $warn = [];
    foreach ($req as $q) {
        $ok = false; $seen = null; $done = null;
        foreach (explode('|', $q) as $c) {
            if (!tr_station($setup, $line, $c)) { $ok = true; break; }   // a station not set up on this line is not asked for
            $r = tr_one($a, 'SELECT result FROM tr_result WHERE serial = ? AND station = ?', [$serial, $c]);
            if ($r && $r['result'] === 'OK') { $ok = true; break; }
            if ($r) $done = $done ?? "$c is {$r['result']}";
            $seen = $seen ?? ($r ? "$c is {$r['result']}" : "$c not done");
        }
        if ($ok) continue;
        if (!$strict && $done) { $warn[] = $done; continue; }
        throw new TrRefused("Not cleared before this station: $seen", 'INTERLOCK');
    }
    if ($strict) {
        $ng = tr_one($a, 'SELECT station, defect FROM tr_ng WHERE serial = ? AND closed_at IS NULL ORDER BY id LIMIT 1', [$serial]);
        if ($ng) throw new TrRefused("Open NG ({$ng['defect']} at {$ng['station']}) — send the unit to rework first", 'OPEN_NG');
    }
    return $warn;
}

/* ─────────────────────────── station actions ─────────────────────────── */

/**
 * One action at a station. $in: station, line, action, codes[], model, result, defect{dept,type,name}, remark, values, swap, held (s), note, type, id
 * Returns ['ok' => bool, 'msg' => text, …]. A refusal is written in the history and answered with ok = false (red lamp).
 */
function tr_action(array $in, string $op = ''): array
{
    $setup = tr_setup();
    $line = (int)($in['line'] ?? 0);
    $st = tr_station($setup, $line, (string)($in['station'] ?? ''));
    if (!$st || !$st['on']) throw new InvalidArgumentException('This station is not set up (Traceability setup).');
    $act = (string)($in['action'] ?? '');
    $codes = array_values(array_filter(array_map('tr_code', (array)($in['codes'] ?? [])), fn($c) => $c !== ''));
    $held = max(0, min(3600, (int)($in['held'] ?? 0)));
    $inAt = date('Y-m-d H:i:s', strtotime(tr_now()) - $held);
    $op = tr_txt($op, 40);
    try {
        return tr_tx(function (PDO $a) use ($setup, $st, $line, $act, $codes, $in, $op, $inAt) {
            return match ($act) {
                'generate' => tr_do_generate($a, $setup, $st, $line, $in, $codes, $op, $inAt),
                'scan' => tr_do_scan($a, $setup, $st, $line, $codes, $op, $inAt),
                'marry' => tr_do_marry($a, $setup, $st, $line, $codes, $op, $inAt),
                'test' => tr_do_test($a, $setup, $st, $line, $in, $codes, $op, $inAt),
                'route' => tr_do_route($a, $setup, $st, $line, $codes, $op),
                'rework' => tr_do_rework($a, $setup, $st, $line, $in, $codes, $op, $inAt),
                'label' => tr_do_label($a, $setup, $st, $line, $codes, $op, $inAt),
                'pack' => tr_do_pack($a, $setup, $st, $line, $in, $codes, $op, $inAt),
                'andon' => tr_do_andon($a, $st, $line, $in, $op),
                default => throw new InvalidArgumentException('Unknown action'),
            };
        });
    } catch (TrRefused $e) {
        tr_tx(function (PDO $a) use ($line, $st, $codes, $act, $e, $op) {
            $u = $codes ? tr_resolve($a, $codes[0]) : null;
            tr_event($a, $line, $st['code'], $u['serial'] ?? ($codes[0] ?? null), strtoupper($act), 'REFUSED', ['why' => $e->why, 'msg' => $e->getMessage(), 'codes' => $codes], $op);
        });
        return ['ok' => false, 'why' => $e->why, 'msg' => $e->getMessage()];
    }
}

function tr_need_codes(array $codes, int $n, string $what): void { if (count($codes) < $n) throw new InvalidArgumentException($what); }

function tr_do_generate(PDO $a, array $setup, array $st, int $line, array $in, array $codes, string $op, string $inAt): array
{
    if ($st['mes'] !== 'QR_GEN') throw new InvalidArgumentException('This station does not generate QR codes.');
    $model = tr_txt($in['model'] ?? '', 60);
    if ($model === '') throw new InvalidArgumentException('Choose the model first.');
    $kind = $st['gen'];
    $gp = tr_gen_plan($line, $kind);
    $pr = null; foreach ($gp['rows'] as $p) if (strcasecmp($p['model'], $model) === 0) { $pr = $p; break; }
    $pname = $gp['src'] === 'sub' ? "today's $kind sub-assembly plan" : "today's Assembly plan";
    if (!$pr && $setup['rules']['strictPlan']) throw new TrRefused("$model is not in $pname of Line $line", 'NOT_IN_PLAN');
    if ($pr && $setup['rules']['stopAtPlan'] && (int)$pr['plan'] > 0) {
        $done = (int)(tr_one($a, 'SELECT COUNT(*) c FROM tr_unit WHERE line = ? AND kind = ? AND model = ? AND substr(born_at, 1, 10) = ?', [$line, $kind, $pr['model'], tr_today()])['c'] ?? 0);
        if ($done >= (int)$pr['plan']) throw new TrRefused("{$pr['model']}: the plan of $done is already made ($pname) — the supervisor can raise the plan", 'PLAN_DONE');
    }
    $day = date('ymd', strtotime(tr_now()));
    $n = tr_next($a, "$kind|$line|$day");
    $serial = sprintf('%s%d-%s-%04d', $kind, $line, $day, $n);
    tr_x($a, 'INSERT INTO tr_unit (serial, kind, line, model, code, born_station, born_at, status, qc) VALUES (?, ?, ?, ?, ?, ?, ?, \'WIP\', \'PENDING\')',
        [$serial, $kind, $line, $pr['model'] ?? $model, $pr['code'] ?? null, $st['code'], tr_now()]);
    tr_event($a, $line, $st['code'], $serial, 'GENERATE', 'OK', ['model' => $model, 'label' => $kind . '_QR'], $op, $inAt);
    tr_result($a, $serial, $st['code'], 'OK');
    // Base MP6: the capacitor QR scanned with it
    $part = null;
    if ($codes) { $part = tr_accept_part($a, $setup, $st, $line, ['serial' => $serial, 'model' => $pr['model'] ?? $model], $kind === 'BASE' ? 'CAPACITOR' : 'MODEL', $codes[0]); }
    $made = (int)(tr_one($a, 'SELECT COUNT(*) c FROM tr_unit WHERE line = ? AND kind = ? AND model = ? AND substr(born_at, 1, 10) = ?', [$line, $kind, $pr['model'] ?? $model, tr_today()])['c'] ?? 0);
    return ['ok' => true, 'msg' => "$kind " . ($kind === 'CP' ? 'barcode' : 'QR') . " $serial generated", 'serial' => $serial, 'model' => $pr['model'] ?? $model, 'made' => $made, 'plan' => $pr['plan'] ?? null,
        'print' => ['type' => $kind . '_QR', 'code' => $serial, 'lines' => [$pr['model'] ?? $model, $pr['code'] ?? '', "Line $line · " . tr_now()]], 'part' => $part];
}

function tr_accept_part(PDO $a, array $setup, array $st, int $line, array $u, string $part, string $qr): array
{
    if ($part === 'MODEL') {   // CP MP6: the model QR is the CP QR itself; timers already scanned
        return ['part' => 'MODEL', 'qr' => $qr];
    }
    $dup = tr_one($a, 'SELECT serial, station, at FROM tr_part WHERE part_qr = ?', [$qr]);
    if ($dup) throw new TrRefused("Part QR $qr was already used on {$dup['serial']} ({$dup['station']}, {$dup['at']})", 'DUPLICATE');
    if (tr_unit($a, $qr)) throw new TrRefused("$qr is a unit QR, not a $part QR", 'WRONG_PART');
    $rules = array_values(array_filter($setup['parts'], fn($r) => $r['part'] === $part && strcasecmp($r['model'], $u['model']) === 0));
    $ruled = 0;
    if ($rules) {
        $ok = false; foreach ($rules as $r) if (tr_part_ok($qr, $r['pattern'])) { $ok = true; break; }
        if (!$ok) throw new TrRefused("Wrong $part for {$u['model']}: $qr does not match " . implode(' / ', array_column($rules, 'pattern')), 'WRONG_PART');
        $ruled = 1;
    } elseif ($setup['rules']['strictParts']) {
        throw new TrRefused("No $part rule for {$u['model']} (Traceability setup → Child parts)", 'NO_RULE');
    }
    tr_x($a, 'INSERT INTO tr_part (part_qr, serial, part, station, at, ruled) VALUES (?, ?, ?, ?, ?, ?)', [$qr, $u['serial'], $part, $st['code'], tr_now(), $ruled]);
    tr_event($a, $line, $st['code'], $u['serial'], 'PART', 'OK', ['part' => $part, 'qr' => $qr, 'checked' => (bool)$ruled]);
    return ['part' => $part, 'qr' => $qr, 'checked' => (bool)$ruled];
}

/** SCAN station: codes[0] = the unit QR, codes[1] = the part QR (CP MP6: only the unit — model and timers are checked) */
function tr_do_scan(PDO $a, array $setup, array $st, int $line, array $codes, string $op, string $inAt): array
{
    if ($st['mes'] !== 'SCAN') throw new InvalidArgumentException('This station does not scan parts.');
    tr_need_codes($codes, 1, 'Scan the unit QR.');
    $u = tr_unit($a, $codes[0]);
    if (!$u) throw new TrRefused("{$codes[0]} is not a known QR — it must be generated first", 'UNKNOWN');
    $kind = $st['zone'];
    if ($u['kind'] !== $kind) throw new TrRefused("{$u['serial']} is a {$u['kind']} QR — this station needs a $kind QR", 'WRONG_UNIT');
    if ((int)$u['line'] !== $line) throw new TrRefused("{$u['serial']} belongs to Line {$u['line']}", 'WRONG_LINE');
    if ($st['part'] === 'MODEL') {
        $have = array_column(tr_q($a, 'SELECT part FROM tr_part WHERE serial = ?', [$u['serial']]), 'part');
        $miss = array_values(array_diff(['SPIN_TIMER', 'WASH_TIMER'], $have));
        $need = array_filter($miss, fn($p) => (bool)array_filter($setup['stations'], fn($s) => $s['line'] === $line && $s['zone'] === $kind && $s['part'] === $p && $s['on']));
        if ($need) throw new TrRefused('Not scanned yet: ' . implode(', ', $need), 'MISSING_PART');
        tr_event($a, $line, $st['code'], $u['serial'], 'SCAN', 'OK', ['parts' => $have], $op, $inAt);
        tr_result($a, $u['serial'], $st['code'], 'OK');
        return ['ok' => true, 'msg' => "{$u['serial']} · {$u['model']} · model, spin and wash timer OK", 'serial' => $u['serial'], 'model' => $u['model']];
    }
    tr_need_codes($codes, 2, "Scan the {$st['part']} QR.");
    $p = tr_accept_part($a, $setup, $st, $line, $u, $st['part'], $codes[1]);
    tr_result($a, $u['serial'], $st['code'], 'OK');
    tr_event($a, $line, $st['code'], $u['serial'], 'SCAN', 'OK', ['part' => $st['part']], $op, $inAt);
    return ['ok' => true, 'msg' => "{$st['part']} {$codes[1]} OK for {$u['serial']} ({$u['model']})" . ($p['checked'] ? '' : ' — no part rule yet, not checked'), 'serial' => $u['serial'], 'model' => $u['model'], 'checked' => $p['checked']];
}

/** a sub-assembly that may be married: known, right kind, same line, QC OK (when its zone has a QC station), not married */
function tr_child_ok(PDO $a, array $setup, int $line, string $code, string $kind): array
{
    $u = tr_unit($a, $code);
    if (!$u) throw new TrRefused("$code is not a known QR", 'UNKNOWN');
    if ($u['kind'] !== $kind) throw new TrRefused("$code is a {$u['kind']} QR, a $kind QR is needed", 'WRONG_UNIT');
    if ((int)$u['line'] !== $line) throw new TrRefused("$code belongs to Line {$u['line']}", 'WRONG_LINE');
    if ($u['parent']) throw new TrRefused("$code is already married to {$u['parent']}", 'MARRIED');
    if ($u['status'] === 'SCRAP') throw new TrRefused("$code is scrapped", 'SCRAP');
    $qcSt = array_filter($setup['stations'], fn($s) => $s['line'] === $line && $s['zone'] === $kind && $s['mes'] === 'TEST' && $s['on']);
    if ($qcSt && $u['qc'] !== 'OK') throw new TrRefused("$kind $code quality test is {$u['qc']} — only a QC OK sub-assembly may be married", 'QC_NOT_OK');
    // every scan station of its zone done
    foreach (array_filter($setup['stations'], fn($s) => $s['line'] === $line && $s['zone'] === $kind && $s['mes'] === 'SCAN' && $s['on']) as $s) {
        $r = tr_one($a, 'SELECT result FROM tr_result WHERE serial = ? AND station = ?', [$u['serial'], $s['code']]);
        if (!$r || $r['result'] !== 'OK') throw new TrRefused("$kind $code: {$s['code']} ({$s['part']}) not scanned", 'MISSING_PART');
    }
    return $u;
}

/** MARRY: TUB+BASE (codes: tub, base in any order) → the machine is born; CT (codes: machine code, CT); CP (codes: machine code or CT, CP) */
function tr_do_marry(PDO $a, array $setup, array $st, int $line, array $codes, string $op, string $inAt): array
{
    if ($st['mes'] !== 'MARRY') throw new InvalidArgumentException('This station does not marry units.');
    tr_need_codes($codes, 2, 'Scan both QR codes.');
    if ($st['part'] === 'TUB+BASE') {
        $k0 = tr_unit($a, $codes[0])['kind'] ?? '';
        [$tc, $bc] = $k0 === 'BASE' ? [$codes[1], $codes[0]] : [$codes[0], $codes[1]];
        $tub = tr_child_ok($a, $setup, $line, $tc, 'TUB'); $base = tr_child_ok($a, $setup, $line, $bc, 'BASE');
        if (strcasecmp($tub['model'], $base['model']) !== 0) throw new TrRefused("Model mismatch: Tub {$tub['model']} ≠ Base {$base['model']}", 'MODEL_MISMATCH');
        $day = date('ymd', strtotime(tr_now()));
        $n = tr_next($a, "M|$line|$day");
        $m = sprintf('M%d-%s-%04d', $line, $day, $n);
        tr_x($a, 'INSERT INTO tr_unit (serial, kind, line, model, code, born_station, born_at, status, qc, tub, base) VALUES (?, \'MAIN\', ?, ?, ?, ?, ?, \'WIP\', \'PENDING\', ?, ?)',
            [$m, $line, $tub['model'], $tub['code'] ?: $base['code'], $st['code'], tr_now(), $tub['serial'], $base['serial']]);
        foreach ([$tub, $base] as $c) tr_x($a, 'UPDATE tr_unit SET parent = ?, status = \'MARRIED\' WHERE serial = ?', [$m, $c['serial']]);
        tr_event($a, $line, $st['code'], $m, 'MARRY', 'OK', ['tub' => $tub['serial'], 'base' => $base['serial']], $op, $inAt);
        tr_result($a, $m, $st['code'], 'OK');
        return ['ok' => true, 'msg' => "Machine $m born · Tub {$tub['serial']} + Base {$base['serial']} · {$tub['model']}", 'serial' => $m, 'model' => $tub['model']];
    }
    $kind = $st['part'];   // CT or CP
    $m = null; $child = null;
    foreach ($codes as $c) { $u = tr_unit($a, $c); if ($u && $u['kind'] === $kind && !$u['parent']) $child = $c; }
    foreach ($codes as $c) if ($c !== $child) { $m = tr_resolve($a, $c); if ($m && $m['kind'] === 'MAIN') break; $m = null; }
    if (!$m) throw new TrRefused('Scan a QR of the machine (Tub QR, or CT QR at CP marriage)', 'NO_MACHINE');
    if ((int)$m['line'] !== $line) throw new TrRefused("{$m['serial']} belongs to Line {$m['line']}", 'WRONG_LINE');
    $field = strtolower($kind);
    if ($m[$field]) throw new TrRefused("{$m['serial']} already has a $kind ({$m[$field]})", 'MARRIED');
    if ($kind === 'CP' && !$m['ct']) throw new TrRefused("{$m['serial']} has no Control Table yet — marry the CT first (MP11)", 'INTERLOCK');
    tr_check_requires($a, $setup, $line, $m['serial'], $st['requires']);
    if (!$child) throw new TrRefused("Scan the $kind QR", 'NO_CHILD');
    $c = tr_child_ok($a, $setup, $line, $child, $kind);
    if (strcasecmp($c['model'], $m['model']) !== 0) throw new TrRefused("Model mismatch: machine {$m['model']} ≠ $kind {$c['model']}", 'MODEL_MISMATCH');
    tr_x($a, "UPDATE tr_unit SET $field = ? WHERE serial = ?", [$c['serial'], $m['serial']]);
    tr_x($a, 'UPDATE tr_unit SET parent = ?, status = \'MARRIED\' WHERE serial = ?', [$m['serial'], $c['serial']]);
    tr_event($a, $line, $st['code'], $m['serial'], 'MARRY', 'OK', [$field => $c['serial']], $op, $inAt);
    tr_result($a, $m['serial'], $st['code'], 'OK');
    return ['ok' => true, 'msg' => "$kind {$c['serial']} married to {$m['serial']} · {$m['model']}", 'serial' => $m['serial'], 'model' => $m['model']];
}

function tr_defect(array $in): array
{
    $d = (array)($in['defect'] ?? []);
    $name = tr_txt($d['name'] ?? '', 60);
    if ($name === '') throw new InvalidArgumentException('Write or choose the defect.');
    $dept = tr_txt($d['dept'] ?? '', 30); $type = tr_txt($d['type'] ?? '', 20);
    if ($dept !== '' && !in_array($dept, TR_DEPTS, true)) throw new InvalidArgumentException('Department must be one of the list.');
    if ($type !== '' && !in_array($type, TR_DTYPES, true)) throw new InvalidArgumentException('Defect type must be one of the list.');
    return ['name' => $name, 'dept' => $dept, 'type' => $type];
}

/** TEST: codes[0] = unit (sub-assembly QR at its QC, any machine QR on the main line); result OK / NG */
function tr_do_test(PDO $a, array $setup, array $st, int $line, array $in, array $codes, string $op, string $inAt): array
{
    if ($st['mes'] !== 'TEST') throw new InvalidArgumentException('This is not a test station.');
    tr_need_codes($codes, 1, 'Scan the QR.');
    $res = strtoupper((string)($in['result'] ?? ''));
    if (!in_array($res, ['OK', 'NG'], true)) throw new InvalidArgumentException('Result must be OK or NG.');
    $sub = in_array($st['zone'], TR_KINDS, true);
    $u = $sub ? tr_unit($a, $codes[0]) : tr_resolve($a, $codes[0]);
    if (!$u) throw new TrRefused("{$codes[0]} is not a known QR", 'UNKNOWN');
    if ($sub && $u['kind'] !== $st['zone']) throw new TrRefused("{$u['serial']} is a {$u['kind']} QR — this QC is for {$st['zone']}", 'WRONG_UNIT');
    if (!$sub && $u['kind'] !== 'MAIN') throw new TrRefused("{$u['serial']} is not married to a machine yet", 'NOT_MARRIED');
    if ((int)$u['line'] !== $line) throw new TrRefused("{$u['serial']} belongs to Line {$u['line']}", 'WRONG_LINE');
    $warn = $sub ? [] : tr_check_requires($a, $setup, $line, $u['serial'], $st['requires'], false);
    if ($sub) foreach (array_filter($setup['stations'], fn($s) => $s['line'] === $line && $s['zone'] === $st['zone'] && in_array($s['mes'], ['SCAN'], true) && $s['on'] && $s['seq'] < $st['seq']) as $s) {
        $r = tr_one($a, 'SELECT result FROM tr_result WHERE serial = ? AND station = ?', [$u['serial'], $s['code']]);
        if (!$r || $r['result'] !== 'OK') throw new TrRefused("{$s['code']} ({$s['part']}) not scanned for {$u['serial']}", 'MISSING_PART');
    }
    $vals = [];
    foreach ((array)($in['values'] ?? []) as $k => $v) { $k = tr_txt($k, 20); if ($k !== '' && is_numeric($v) && count($vals) < 12) $vals[$k] = (float)$v; }
    $info = ['test' => $st['test']] + ($vals ? ['values' => $vals] : []);
    $ng = null;
    if ($res === 'NG') {
        $d = tr_defect($in);
        $info['defect'] = $d;
        tr_x($a, 'INSERT INTO tr_ng (serial, line, station, at, dept, dtype, defect, remark, operator) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$u['serial'], $line, $st['code'], tr_now(), $d['dept'], $d['type'], $d['name'], tr_txt($in['remark'] ?? '', 120), $op]);
        $ng = (int)$a->lastInsertId();
        if (!$sub) tr_x($a, 'UPDATE tr_unit SET status = \'REWORK\' WHERE serial = ?', [$u['serial']]);
        tr_auto_andon($a, $setup, $line, $st['code'], $op);
    }
    if ($sub) tr_x($a, 'UPDATE tr_unit SET qc = ?, status = ? WHERE serial = ?', [$res, $res === 'OK' ? 'OK' : 'NG', $u['serial']]);
    tr_event($a, $line, $st['code'], $u['serial'], 'TEST', $res, $info, $op, $inAt);
    tr_result($a, $u['serial'], $st['code'], $res);
    return ['ok' => true, 'result' => $res, 'msg' => "{$st['test']} $res · {$u['serial']} · {$u['model']}" . ($res === 'NG' ? " · {$info['defect']['name']}" : ''), 'serial' => $u['serial'], 'model' => $u['model'], 'ng' => $ng, 'warn' => $warn,
        'print' => $res === 'OK' && in_array('Printer', $st['devices'], true) ? ['type' => 'OK', 'code' => $u['serial'], 'lines' => ["{$st['test']} OK", $u['model'], tr_now()]] : null];
}

/** n NG at the same station within 60 min → a Quality andon (once while one is open) */
function tr_auto_andon(PDO $a, array $setup, int $line, string $station, string $op): void
{
    $n = $setup['rules']['ngRepeat']; if ($n < 1) return;
    $since = date('Y-m-d H:i:s', strtotime(tr_now()) - 3600);
    $c = (int)(tr_one($a, 'SELECT COUNT(*) c FROM tr_ng WHERE line = ? AND station = ? AND at >= ?', [$line, $station, $since])['c'] ?? 0);
    if ($c < $n) return;
    if (tr_one($a, 'SELECT id FROM tr_andon WHERE line = ? AND station = ? AND type = \'Quality\' AND closed_at IS NULL', [$line, $station])) return;
    tr_x($a, 'INSERT INTO tr_andon (line, station, type, note, opened_at, opened_by, auto) VALUES (?, ?, \'Quality\', ?, ?, ?, 1)', [$line, $station, "$c NG in the last hour", tr_now(), $op ?: 'auto']);
}

/** AUTO: rework routing — open NG / a failed test → REWORK, else pass */
function tr_do_route(PDO $a, array $setup, array $st, int $line, array $codes, string $op): array
{
    if ($st['mes'] !== 'AUTO') throw new InvalidArgumentException('This is not a transfer station.');
    tr_need_codes($codes, 1, 'Scan the CP QR.');
    $m = tr_resolve($a, $codes[0]);
    if (!$m || $m['kind'] !== 'MAIN') throw new TrRefused("{$codes[0]} is not a machine QR", 'UNKNOWN');
    $why = [];
    foreach (tr_q($a, 'SELECT station, defect FROM tr_ng WHERE serial = ? AND closed_at IS NULL', [$m['serial']]) as $n) $why[] = "{$n['defect']} at {$n['station']}";
    foreach (tr_q($a, 'SELECT station, result FROM tr_result WHERE serial = ? AND result <> \'OK\'', [$m['serial']]) as $r) $why[] = "{$r['station']} {$r['result']}";
    $why = array_values(array_unique($why));
    $route = $why ? 'REWORK' : 'OK';
    if ($route === 'REWORK') tr_x($a, 'UPDATE tr_unit SET status = \'REWORK\' WHERE serial = ?', [$m['serial']]);
    tr_event($a, $line, $st['code'], $m['serial'], 'ROUTE', $route, $why ? ['why' => $why] : []);
    tr_result($a, $m['serial'], $st['code'], 'OK');
    return ['ok' => true, 'route' => $route, 'msg' => $route === 'OK' ? "{$m['serial']} OK — goes on" : "{$m['serial']} → REWORK line: " . implode(', ', $why), 'serial' => $m['serial'], 'model' => $m['model']];
}

/**
 * REWORK: codes[0] = machine; step 'open' lists the open NG; 'close' with action text, result OK / SCRAP and an optional
 * swap {kind, new} of a sub-assembly (the old marriage is closed, the new one written)
 */
function tr_do_rework(PDO $a, array $setup, array $st, int $line, array $in, array $codes, string $op, string $inAt): array
{
    if ($st['mes'] !== 'REWORK') throw new InvalidArgumentException('This is not the rework station.');
    tr_need_codes($codes, 1, 'Scan the CP QR.');
    $m = tr_resolve($a, $codes[0]);
    if (!$m || $m['kind'] !== 'MAIN') throw new TrRefused("{$codes[0]} is not a machine QR", 'UNKNOWN');
    $open = tr_q($a, 'SELECT id, station, at, dept, dtype, defect, remark FROM tr_ng WHERE serial = ? AND closed_at IS NULL ORDER BY id', [$m['serial']]);
    $failed = tr_q($a, 'SELECT station, result FROM tr_result WHERE serial = ? AND result <> \'OK\'', [$m['serial']]);
    if (($in['step'] ?? 'open') === 'open') {
        tr_event($a, $line, $st['code'], $m['serial'], 'REWORK_IN', 'OK', ['open' => count($open)], $op, $inAt);
        return ['ok' => true, 'msg' => count($open) ? count($open) . " open NG on {$m['serial']}" : "{$m['serial']} has no open NG", 'serial' => $m['serial'], 'model' => $m['model'], 'open' => $open, 'failed' => $failed,
            'children' => ['TUB' => $m['tub'], 'BASE' => $m['base'], 'CT' => $m['ct'], 'CP' => $m['cp']]];
    }
    $action = tr_txt($in['remark'] ?? '', 120);
    if ($action === '') throw new InvalidArgumentException('Write what was done.');
    $res = strtoupper((string)($in['result'] ?? 'OK'));
    if (!in_array($res, ['OK', 'SCRAP'], true)) throw new InvalidArgumentException('Result must be OK or SCRAP.');
    $swap = (array)($in['swap'] ?? []);
    $sinfo = null;
    if (!empty($swap['new'])) {
        $kind = strtoupper((string)($swap['kind'] ?? ''));
        if (!in_array($kind, TR_KINDS, true)) throw new InvalidArgumentException('Choose which sub-assembly is changed.');
        $f = strtolower($kind);
        $new = tr_child_ok($a, $setup, $line, tr_code($swap['new']), $kind);
        if (strcasecmp($new['model'], $m['model']) !== 0) throw new TrRefused("Model mismatch: machine {$m['model']} ≠ new $kind {$new['model']}", 'MODEL_MISMATCH');
        $old = $m[$f];
        if ($old) tr_x($a, 'UPDATE tr_unit SET parent = NULL, status = \'NG\', qc = \'NG\' WHERE serial = ?', [$old]);
        tr_x($a, "UPDATE tr_unit SET $f = ? WHERE serial = ?", [$new['serial'], $m['serial']]);
        tr_x($a, 'UPDATE tr_unit SET parent = ?, status = \'MARRIED\' WHERE serial = ?', [$m['serial'], $new['serial']]);
        tr_event($a, $line, $st['code'], $m['serial'], 'SWAP', 'OK', ['kind' => $kind, 'old' => $old, 'new' => $new['serial']], $op);
        $sinfo = ['kind' => $kind, 'old' => $old, 'new' => $new['serial']];
    }
    tr_x($a, 'UPDATE tr_ng SET closed_at = ?, action = ?, closed_by = ?, result = ? WHERE serial = ? AND closed_at IS NULL', [tr_now(), $action, $op, $res, $m['serial']]);
    // a failed test is cleared for a re-test (its result becomes REWORKED; the test station must be passed again)
    tr_x($a, 'UPDATE tr_result SET result = \'REWORKED\' WHERE serial = ? AND result = \'NG\'', [$m['serial']]);
    tr_x($a, 'UPDATE tr_unit SET status = ? WHERE serial = ?', [$res === 'OK' ? 'WIP' : 'SCRAP', $m['serial']]);
    tr_event($a, $line, $st['code'], $m['serial'], 'REWORK_OUT', $res, ['action' => $action, 'closed' => count($open)] + ($sinfo ? ['swap' => $sinfo] : []), $op, $inAt);
    tr_result($a, $m['serial'], $st['code'], $res === 'OK' ? 'OK' : 'NG');
    return ['ok' => true, 'msg' => $res === 'OK' ? "{$m['serial']} reworked — back to the line for re-test" : "{$m['serial']} scrapped", 'serial' => $m['serial'], 'model' => $m['model']];
}

function tr_label_of(array $setup, string $model): array
{
    foreach ($setup['labels'] as $l) if (strcasecmp($l['model'], $model) === 0) return $l;
    return ['model' => $model, 'mrp' => null, 'bee' => '', 'capacity' => ''];
}

/** LABEL (MP50): every test before OK → FG serial, BEE label and silver sticker, XML */
function tr_do_label(PDO $a, array $setup, array $st, int $line, array $codes, string $op, string $inAt): array
{
    if ($st['mes'] !== 'LABEL') throw new InvalidArgumentException('This is not the label station.');
    tr_need_codes($codes, 1, 'Scan the CP QR.');
    $m = tr_resolve($a, $codes[0]);
    if (!$m || $m['kind'] !== 'MAIN') throw new TrRefused("{$codes[0]} is not a machine QR", 'UNKNOWN');
    if (!$m['cp']) throw new TrRefused("{$m['serial']} has no Control Panel married", 'INTERLOCK');
    tr_check_requires($a, $setup, $line, $m['serial'], $st['requires']);
    $lab = tr_label_of($setup, $m['model']);
    if (!$m['fg_serial']) {
        $day = date('ymd', strtotime(tr_now()));
        $n = tr_next($a, "FG|$line|$day");
        $fg = sprintf('%s%d%s%05d', $setup['rules']['fgPrefix'], $line, $day, $n);
        $bee = 'BEE' . $fg;
        tr_x($a, 'UPDATE tr_unit SET fg_serial = ?, bee = ? WHERE serial = ?', [$fg, $bee, $m['serial']]);
        $m['fg_serial'] = $fg; $m['bee'] = $bee;
    }
    $xml = '<?xml version="1.0" encoding="UTF-8"?>' . "\n<unit>"
        . '<serial>' . htmlspecialchars($m['fg_serial']) . '</serial><model>' . htmlspecialchars($m['model']) . '</model><code>' . htmlspecialchars((string)$m['code']) . '</code>'
        . '<line>' . $line . '</line><bee>' . htmlspecialchars($lab['bee']) . '</bee><capacity>' . htmlspecialchars($lab['capacity']) . '</capacity>'
        . '<tub>' . $m['tub'] . '</tub><base>' . $m['base'] . '</base><ct>' . $m['ct'] . '</ct><cp>' . $m['cp'] . '</cp><at>' . tr_now() . "</at></unit>\n";
    tr_event($a, $line, $st['code'], $m['serial'], 'LABEL', 'OK', ['fg' => $m['fg_serial'], 'bee' => $m['bee'], 'xml' => $xml], $op, $inAt);
    tr_result($a, $m['serial'], $st['code'], 'OK');
    return ['ok' => true, 'msg' => "Serial {$m['fg_serial']} · BEE + silver labels for {$m['model']}", 'serial' => $m['serial'], 'model' => $m['model'], 'fg' => $m['fg_serial'], 'xml' => $xml,
        'print' => [['type' => 'BEE', 'code' => $m['bee'], 'lines' => [$m['model'], 'BEE star ' . ($lab['bee'] ?: '—'), 'Serial ' . $m['fg_serial']]],
            ['type' => 'SILVER', 'code' => $m['fg_serial'], 'lines' => [$m['model'], (string)$m['code'], ($lab['capacity'] ? $lab['capacity'] . ' · ' : '') . 'Line ' . $line]]]];
}

/** PACK (MP57): BEE label + serial scanned and matched → MRP label, unit FG */
function tr_do_pack(PDO $a, array $setup, array $st, int $line, array $in, array $codes, string $op, string $inAt): array
{
    if ($st['mes'] !== 'PACK') throw new InvalidArgumentException('This is not the packing station.');
    tr_need_codes($codes, 2, 'Scan the BEE label and the serial number.');
    $m1 = tr_resolve($a, $codes[0]); $m2 = tr_resolve($a, $codes[1]);
    if (!$m1 || !$m2) throw new TrRefused('A scanned label is not known', 'UNKNOWN');
    if ($m1['serial'] !== $m2['serial']) throw new TrRefused("BEE label and serial belong to different machines ({$m1['serial']} ≠ {$m2['serial']})", 'MISMATCH');
    $m = $m1;
    tr_check_requires($a, $setup, $line, $m['serial'], $st['requires']);
    $lab = tr_label_of($setup, $m['model']);
    $carton = tr_code($in['carton'] ?? '') ?: null;
    tr_x($a, 'UPDATE tr_unit SET status = \'FG\', fg_at = ?, mrp = ?, carton = COALESCE(?, carton) WHERE serial = ?', [tr_now(), $lab['mrp'], $carton, $m['serial']]);
    tr_event($a, $line, $st['code'], $m['serial'], 'PACK', 'OK', ['mrp' => $lab['mrp'], 'carton' => $carton], $op, $inAt);
    tr_result($a, $m['serial'], $st['code'], 'OK');
    return ['ok' => true, 'msg' => "{$m['fg_serial']} packed · MRP " . ($lab['mrp'] !== null ? '₹' . number_format($lab['mrp'], 2) : 'not set'), 'serial' => $m['serial'], 'model' => $m['model'],
        'print' => ['type' => 'MRP', 'code' => (string)$m['fg_serial'], 'lines' => [$m['model'], 'MRP ₹ ' . ($lab['mrp'] !== null ? number_format($lab['mrp'], 2) : '—') . ' (incl. of all taxes)', 'Serial ' . $m['fg_serial'], 'Mfd ' . date('m/Y', strtotime(tr_now()))]]];
}

/** ANDON: step open (type, note) · ack (id) · close (id) */
function tr_do_andon(PDO $a, array $st, int $line, array $in, string $op): array
{
    $step = (string)($in['step'] ?? 'open');
    if ($step === 'open') {
        $type = (string)($in['type'] ?? '');
        if (!in_array($type, TR_ANDON, true)) throw new InvalidArgumentException('Choose who is called.');
        if (tr_one($a, 'SELECT id FROM tr_andon WHERE line = ? AND station = ? AND type = ? AND closed_at IS NULL', [$line, $st['code'], $type])) return ['ok' => true, 'msg' => "$type already called"];
        tr_x($a, 'INSERT INTO tr_andon (line, station, type, note, opened_at, opened_by) VALUES (?, ?, ?, ?, ?, ?)', [$line, $st['code'], $type, tr_txt($in['note'] ?? '', 120), tr_now(), $op]);
        return ['ok' => true, 'msg' => "$type called to {$st['code']}"];
    }
    $id = (int)($in['id'] ?? 0);
    $r = tr_one($a, 'SELECT * FROM tr_andon WHERE id = ? AND line = ?', [$id, $line]);
    if (!$r || $r['closed_at']) throw new InvalidArgumentException('This call is not open.');
    if ($step === 'ack') tr_x($a, 'UPDATE tr_andon SET ack_at = COALESCE(ack_at, ?), ack_by = COALESCE(ack_by, ?) WHERE id = ?', [tr_now(), $op, $id]);
    elseif ($step === 'close') tr_x($a, 'UPDATE tr_andon SET closed_at = ?, closed_by = ? WHERE id = ?', [tr_now(), $op, $id]);
    else throw new InvalidArgumentException('Unknown step');
    return ['ok' => true, 'msg' => $step === 'ack' ? 'Call taken' : 'Call closed'];
}

/* ─────────────────────────── reading ─────────────────────────── */

/** escalation of an open call: the levels reached by now (matrix of its type; a row for the line wins over line 0) */
function tr_escalation(array $esc, array $andon, ?int $nowT = null): array
{
    $mins = max(0, (int)floor((($nowT ?? strtotime(tr_now())) - strtotime($andon['opened_at'])) / 60));
    $rows = array_values(array_filter($esc, fn($e) => $e['type'] === $andon['type'] && ($e['line'] === 0 || $e['line'] === (int)$andon['line'])));
    $byLv = [];
    foreach ($rows as $e) if (!isset($byLv[$e['level']]) || $e['line'] > $byLv[$e['level']]['line']) $byLv[$e['level']] = $e;
    ksort($byLv);
    $reached = array_values(array_filter($byLv, fn($e) => $e['afterMin'] <= $mins));
    $next = array_values(array_filter($byLv, fn($e) => $e['afterMin'] > $mins))[0] ?? null;
    return ['mins' => $mins, 'level' => $reached ? end($reached)['level'] : 0, 'notify' => $reached, 'next' => $next ? ['level' => $next['level'], 'name' => $next['name'], 'inMin' => $next['afterMin'] - $mins] : null];
}

function tr_andons(PDO $a, array $setup, array $lines, bool $openOnly = true, ?string $day = null): array
{
    $in = implode(',', array_map('intval', $lines ?: [0]));
    $rows = tr_q($a, "SELECT * FROM tr_andon WHERE line IN ($in) " . ($openOnly ? 'AND closed_at IS NULL' : 'AND substr(opened_at, 1, 10) = ?') . ' ORDER BY opened_at DESC LIMIT 200', $openOnly ? [] : [$day ?? tr_today()]);
    foreach ($rows as &$r) { $r['esc'] = $r['closed_at'] ? null : tr_escalation($setup['esc'], $r); $r['auto'] = (bool)$r['auto']; }
    return $rows;
}

/** Everything about one code: the unit (and its machine), children, parts, history, NG, labels. */
function tr_search(string $code): ?array
{
    $a = tr_db();
    $u = tr_unit($a, $code);
    if (!$u) {
        $p = tr_one($a, 'SELECT serial FROM tr_part WHERE part_qr = ?', [tr_code($code)]);
        if ($p) $u = tr_unit($a, $p['serial']);
    }
    if (!$u) return null;
    $m = $u['parent'] ? tr_unit($a, $u['parent']) : $u;
    $ids = array_values(array_filter([$m['serial'], $m['tub'], $m['base'], $m['ct'], $m['cp']]));
    if (!in_array($u['serial'], $ids, true)) $ids[] = $u['serial'];
    $ph = implode(',', array_fill(0, count($ids), '?'));
    $units = tr_q($a, "SELECT * FROM tr_unit WHERE serial IN ($ph)", $ids);
    $ev = tr_q($a, "SELECT * FROM tr_event WHERE serial IN ($ph) ORDER BY id", $ids);
    foreach ($ev as &$e) $e['info'] = $e['info'] ? json_decode($e['info'], true) : null;
    return ['code' => tr_code($code), 'unit' => $u, 'machine' => $m['kind'] === 'MAIN' ? $m : null, 'units' => $units,
        'parts' => tr_q($a, "SELECT * FROM tr_part WHERE serial IN ($ph) ORDER BY at", $ids),
        'results' => tr_q($a, "SELECT * FROM tr_result WHERE serial IN ($ph) ORDER BY at", $ids),
        'ng' => tr_q($a, "SELECT * FROM tr_ng WHERE serial IN ($ph) ORDER BY id", $ids), 'events' => $ev];
}

/** Live view of a line: every MES station with today's counts, units waiting, open calls, last events. */
function tr_live(int $line, ?string $day = null): array
{
    $a = tr_db(); $setup = tr_setup();
    $day = $day ?? tr_today();
    $st = array_values(array_filter($setup['stations'], fn($s) => $s['line'] === $line && $s['on']));
    $cnt = [];
    foreach (tr_q($a, 'SELECT station, result, COUNT(*) n, MAX(at) last FROM tr_event WHERE line = ? AND substr(at, 1, 10) = ? AND kind NOT IN (\'PART\', \'SWAP\', \'REWORK_IN\') GROUP BY station, result', [$line, $day]) as $r) {
        $c = &$cnt[$r['station']]; $c[$r['result']] = (int)$r['n']; $c['last'] = max($c['last'] ?? '', $r['last']); unset($c);
    }
    $fp = [];
    foreach (tr_q($a, 'SELECT r.station, SUM(r.first_result = \'OK\') ok, COUNT(*) n FROM tr_result r JOIN tr_unit u ON u.serial = r.serial WHERE u.line = ? AND substr(r.at, 1, 10) = ? GROUP BY r.station', [$line, $day]) as $r)
        $fp[$r['station']] = ['ok' => (int)$r['ok'], 'n' => (int)$r['n']];
    $wip = [];
    foreach (tr_q($a, 'SELECT last_station, COUNT(*) n FROM tr_unit WHERE line = ? AND status IN (\'WIP\', \'OK\', \'REWORK\') AND parent IS NULL GROUP BY last_station', [$line]) as $r) $wip[$r['last_station']] = (int)$r['n'];
    $ct = [];
    foreach (tr_q($a, 'SELECT station, AVG((julianday(at) - julianday(in_at)) * 86400) s FROM tr_event WHERE line = ? AND substr(at, 1, 10) = ? AND in_at IS NOT NULL AND in_at < at GROUP BY station', [$line, $day]) as $r) $ct[$r['station']] = round((float)$r['s'], 1);
    $stations = [];
    foreach ($st as $s) {
        if ($s['mes'] === 'NONE') continue;
        $c = $cnt[$s['code']] ?? [];
        $stations[] = $s + ['today' => ['ok' => (int)($c['OK'] ?? 0) + (int)($c['REWORK'] ?? 0), 'ng' => (int)($c['NG'] ?? 0), 'refused' => (int)($c['REFUSED'] ?? 0), 'last' => $c['last'] ?? null],
            'fpy' => $fp[$s['code']] ?? null, 'wip' => $wip[$s['code']] ?? 0, 'avgSec' => $ct[$s['code']] ?? null];
    }
    $made = []; foreach (tr_q($a, 'SELECT kind, COUNT(*) n FROM tr_unit WHERE line = ? AND substr(born_at, 1, 10) = ? GROUP BY kind', [$line, $day]) as $r) $made[$r['kind']] = (int)$r['n'];
    $fg = (int)(tr_one($a, 'SELECT COUNT(*) c FROM tr_unit WHERE line = ? AND substr(fg_at, 1, 10) = ?', [$line, $day])['c'] ?? 0);
    $rw = (int)(tr_one($a, 'SELECT COUNT(*) c FROM tr_unit WHERE line = ? AND kind = \'MAIN\' AND status = \'REWORK\'', [$line])['c'] ?? 0);
    $ngTop = tr_q($a, 'SELECT defect, station, COUNT(*) n FROM tr_ng WHERE line = ? AND substr(at, 1, 10) = ? GROUP BY defect, station ORDER BY n DESC LIMIT 8', [$line, $day]);
    $last = tr_q($a, 'SELECT at, station, serial, kind, result, info FROM tr_event WHERE line = ? ORDER BY id DESC LIMIT 25', [$line]);
    foreach ($last as &$e) $e['info'] = $e['info'] ? json_decode($e['info'], true) : null;
    return ['line' => $line, 'day' => $day, 'now' => tr_now(), 'stations' => $stations, 'made' => $made, 'fg' => $fg, 'inRework' => $rw, 'ngTop' => $ngTop,
        'andon' => tr_andons($a, $setup, [$line]), 'andonToday' => tr_andons($a, $setup, [$line], false, $day), 'last' => $last, 'plan' => tr_plan_rows($line, $day)];
}

/**
 * KPI numbers of the period from the scans (KPI Sr 18–22): null where nothing was scanned.
 *  trace     FG units with all four sub-assemblies married ÷ FG units
 *  childpart part scans accepted ÷ (accepted + refused as wrong / duplicate / no rule)
 *  functest  FT first-time OK ÷ units tested · hvir: HVIR 1 + HVIR 2 · leak: LQC
 */
function tr_kpi(array $lines, string $start, string $end): array
{
    $a = tr_db();
    $in = implode(',', array_map('intval', $lines ?: [0]));
    $fg = tr_one($a, "SELECT COUNT(*) n, SUM(tub IS NOT NULL AND base IS NOT NULL AND ct IS NOT NULL AND cp IS NOT NULL) fullc FROM tr_unit WHERE kind = 'MAIN' AND line IN ($in) AND substr(fg_at, 1, 10) BETWEEN ? AND ?", [$start, $end]);
    $parts = (int)(tr_one($a, "SELECT COUNT(*) c FROM tr_event WHERE kind = 'PART' AND result = 'OK' AND line IN ($in) AND substr(at, 1, 10) BETWEEN ? AND ?", [$start, $end])['c'] ?? 0);
    $ref = 0;
    foreach (tr_q($a, "SELECT info FROM tr_event WHERE result = 'REFUSED' AND line IN ($in) AND substr(at, 1, 10) BETWEEN ? AND ?", [$start, $end]) as $r) {
        $w = json_decode((string)$r['info'], true)['why'] ?? ''; if (in_array($w, ['WRONG_PART', 'DUPLICATE', 'NO_RULE'], true)) $ref++;
    }
    $t = [];
    foreach (tr_q($a, "SELECT json_extract(e.info, '$.test') test, e.serial, MIN(e.id) id FROM tr_event e WHERE e.kind = 'TEST' AND e.line IN ($in) AND substr(e.at, 1, 10) BETWEEN ? AND ? GROUP BY test, e.serial", [$start, $end]) as $r) {
        $first = tr_one($a, 'SELECT result FROM tr_event WHERE id = ?', [$r['id']]);
        $k = (string)$r['test']; $t[$k]['n'] = ($t[$k]['n'] ?? 0) + 1; $t[$k]['ok'] = ($t[$k]['ok'] ?? 0) + (($first['result'] ?? '') === 'OK' ? 1 : 0);
    }
    $pct = fn($ok, $n) => $n > 0 ? round($ok * 100 / $n, 2) : null;
    $sum = function (array $keys) use ($t) { $n = 0; $ok = 0; foreach ($keys as $k) { $n += $t[$k]['n'] ?? 0; $ok += $t[$k]['ok'] ?? 0; } return [$ok, $n]; };
    [$fo, $fn] = $sum(['FT']); [$ho, $hn] = $sum(['HVIR1', 'HVIR2']); [$lo, $ln] = $sum(['LQC']);
    return ['trace' => ['value' => $pct((int)($fg['fullc'] ?? 0), (int)($fg['n'] ?? 0)), 'ok' => (int)($fg['fullc'] ?? 0), 'n' => (int)($fg['n'] ?? 0)],
        'childpart' => ['value' => $pct($parts, $parts + $ref), 'ok' => $parts, 'n' => $parts + $ref],
        'functest' => ['value' => $pct($fo, $fn), 'ok' => $fo, 'n' => $fn], 'hvir' => ['value' => $pct($ho, $hn), 'ok' => $ho, 'n' => $hn],
        'leak' => ['value' => $pct($lo, $ln), 'ok' => $lo, 'n' => $ln], 'tests' => $t];
}

/**
 * 08-12-2026: the route of a unit at its MES stations — every MES station of its zone (a machine: the main line, its
 * sub-assemblies not listed) in line order, with the unit's last result there ('' = not yet).
 */
function tr_route(int $line, string $serial): array
{
    $a = tr_db(); $setup = tr_setup();
    $u = tr_one($a, 'SELECT kind FROM tr_unit WHERE serial = ?', [$serial]);
    if (!$u) return [];
    $zones = $u['kind'] === 'MAIN' ? ['MAIN', 'RW'] : [$u['kind']];
    $res = [];
    foreach (tr_q($a, 'SELECT station, result FROM tr_result WHERE serial = ?', [$serial]) as $r) $res[$r['station']] = $r['result'];
    $out = [];
    foreach ($setup['stations'] as $s) {
        if ($s['line'] !== $line || !$s['on'] || $s['mes'] === 'NONE' || !in_array($s['zone'], $zones, true)) continue;
        if ($s['zone'] === 'RW' && !isset($res[$s['code']])) continue;
        $out[] = ['code' => $s['code'], 'mp' => $s['mp'], 'mes' => $s['mes'], 'test' => $s['test'], 'result' => $res[$s['code']] ?? ''];
    }
    return $out;
}
