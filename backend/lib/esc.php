<?php
/**
 * esc.php — line breakdown escalation matrix (09-12-2026, plant: "escalation matrix line ke according, admin mein
 * setup, dashboard for tracing").
 *
 * Kept in the store 'esc_matrix':
 *   types     [{code, label, color}]                 e.g. B1 line stopped, B2 line running with a problem
 *   matrices  {"0": {levels}, "2": {levels}, …}       "0" = every line; a line with its own matrix uses that one
 *   levels    [{level, boxes:[{role, name, phone, email}], times:{B1: min|null, …}, atOnce, notify:{app, email, whatsapp}}]
 *             times = minutes after the line stopped at which this level is told, if the breakdown is not fixed by then
 *   updatedAt, updatedBy, history [{at, by, what}] (last 30)
 * The line databases are not touched.
 */
declare(strict_types=1);

const ESC_MAX_LEVELS = 10;
const ESC_MAX_BOXES = 6;
const ESC_MAX_MIN = 30 * 24 * 60;

function esc_txt($v, int $max): string
{
    $s = trim(preg_replace('/\s+/u', ' ', strip_tags((string)$v)));
    return mb_substr($s, 0, $max);
}

/** the matrix the plant starts with (19-12-2026, plant: "assembly line ke according": the assembly line's own chain —
 *  operator / line leader → line supervisor → production engineer, with maintenance beside them at L2–L4) */
function esc_default(): array
{
    $L = fn(int $lv, array $roles, $b1, $b2, bool $once = false) => ['level' => $lv, 'boxes' => array_map(fn($r) => ['role' => $r, 'name' => '', 'phone' => '', 'email' => ''], $roles),
        'times' => ['B1' => $b1, 'B2' => $b2], 'atOnce' => $once, 'notify' => ['app' => true, 'email' => $lv >= 3, 'whatsapp' => $lv >= 4]];
    return [
        'types' => [['code' => 'B1', 'label' => 'Breakdown, line stopped', 'color' => '#B71C1C'], ['code' => 'B2', 'label' => 'Breakdown, line running with a problem', 'color' => '#E8711A']],
        'matrices' => ['0' => ['levels' => [
            $L(1, ['Operator / Line Leader'], 0, 0, true),
            $L(2, ['Line Supervisor', 'Maintenance Technician'], 0, 0),
            $L(3, ['Production Engineer', 'Maintenance Engineer'], 30, 360),
            $L(4, ['Production Manager', 'Maintenance Manager', 'Quality Manager'], 60, 240),
            $L(5, ['Plant Head'], 240, 1440),
            $L(6, ['Senior Vice President'], 480, 2880),
            $L(7, ['President'], 480, 4320),
        ]]],
    ];
}

function esc_clean(array $d): array
{
    $def = esc_default();
    $types = [];
    foreach ((array)($d['types'] ?? $def['types']) as $t) {
        $code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)($t['code'] ?? '')));
        $code = substr($code, 0, 6);
        if ($code === '' || isset($types[$code])) continue;
        $color = preg_match('/^#[0-9A-Fa-f]{6}$/', (string)($t['color'] ?? '')) ? strtoupper((string)$t['color']) : '#B71C1C';
        $label = esc_txt($t['label'] ?? $code, 60) ?: $code;
        $label = ['Breakdown, machine stopped' => 'Breakdown, line stopped', 'Breakdown, machine running with a problem' => 'Breakdown, line running with a problem'][$label] ?? $label;   // 09-12-2026: line, not machine
        $types[$code] = ['code' => $code, 'label' => $label, 'color' => $color];
        if (count($types) >= 6) break;
    }
    if (!$types) $types = array_column($def['types'], null, 'code');
    $codes = array_keys($types);
    $mats = [];
    foreach ((array)($d['matrices'] ?? $def['matrices']) as $line => $m) {
        $ln = (int)$line;
        if ($ln < 0 || $ln > 20 || (string)$ln !== (string)$line) continue;
        $levels = [];
        foreach (array_slice((array)($m['levels'] ?? []), 0, ESC_MAX_LEVELS) as $i => $l) {
            $boxes = [];
            foreach (array_slice((array)($l['boxes'] ?? []), 0, ESC_MAX_BOXES) as $b) {
                $role = esc_txt($b['role'] ?? '', 40);
                if ($role === '') continue;
                $boxes[] = ['role' => $role, 'name' => esc_txt($b['name'] ?? '', 40), 'phone' => substr(preg_replace('/[^0-9+ \-]/', '', (string)($b['phone'] ?? '')), 0, 20),
                    'email' => filter_var(trim((string)($b['email'] ?? '')), FILTER_VALIDATE_EMAIL) ? substr(trim((string)$b['email']), 0, 80) : ''];
            }
            if (!$boxes) continue;
            $once = !empty($l['atOnce']);
            $times = [];
            foreach ($codes as $c) {
                $v = $l['times'][$c] ?? null;
                $times[$c] = $once ? 0 : (is_numeric($v) ? max(0, min(ESC_MAX_MIN, (int)round((float)$v))) : null);
            }
            $n = (array)($l['notify'] ?? []);
            $levels[] = ['level' => count($levels) + 1, 'boxes' => $boxes, 'times' => $times, 'atOnce' => $once,
                'notify' => ['app' => !isset($n['app']) || !empty($n['app']), 'email' => !empty($n['email']), 'whatsapp' => !empty($n['whatsapp'])]];
        }
        if ($levels) $mats[(string)$ln] = ['levels' => $levels];
    }
    if (!isset($mats['0'])) $mats['0'] = esc_clean_levels_default($codes);
    ksort($mats, SORT_NUMERIC);
    return ['types' => array_values($types), 'matrices' => $mats];
}

/** the default levels with the times of types the default does not know left blank */
function esc_clean_levels_default(array $codes): array
{
    $lv = esc_default()['matrices']['0']['levels'];
    foreach ($lv as &$l) { $t = []; foreach ($codes as $c) $t[$c] = $l['atOnce'] ? 0 : ($l['times'][$c] ?? null); $l['times'] = $t; }
    return ['levels' => $lv];
}

/** the matrix of a line: its own, else the one for every line */
function esc_matrix_for(array $cfg, int $line): array
{
    return $cfg['matrices'][(string)$line] ?? $cfg['matrices']['0'];
}

/** escalation of a breakdown open for $mins minutes: the levels told by now and the next one */
function esc_state(array $levels, string $type, int $mins): array
{
    $told = []; $next = null;
    foreach ($levels as $l) {
        $t = $l['times'][$type] ?? null;
        if ($t === null) continue;
        if ($t <= $mins) $told[] = $l['level'];
        elseif ($next === null || $t < $next['at']) $next = ['level' => $l['level'], 'at' => $t, 'inMin' => $t - $mins];
    }
    return ['level' => $told ? max($told) : 0, 'told' => $told, 'next' => $next];
}

/**
 * The logins that have a position (Setup → Users → Position), for the boxes of the matrix: a box is told to the logins
 * whose position is its role and whose lines take in the line ([] = every line). 09-12-2026: a box with nobody in that
 * position yet goes to the admin ("abhi sab admin par rakhna") — `admins` lists them.
 * $full = false (not an admin asking): no user IDs.
 */
function esc_people(array $users, bool $full): array
{
    $people = []; $admins = [];
    foreach ($users as $name => $u) {
        $role = (string)($u['role'] ?? '');
        if ($role === 'tv' || !auth_user_active($u)) continue;
        $info = auth_user_info($u);
        $disp = mb_substr((string)($u['display'] ?? $name), 0, 40);
        if ($role === 'admin') $admins[] = ['display' => $disp, 'phone' => $info['phone'], 'email' => $info['email']] + ($full ? ['user' => (string)$name] : []);
        if ($info['position'] === '') continue;
        $people[] = ['display' => $disp, 'position' => $info['position'], 'lines' => $info['lines'], 'role' => $role, 'phone' => $info['phone'], 'email' => $info['email']]
            + ($full ? ['user' => (string)$name] : []);
    }
    return ['people' => $people, 'admins' => $admins];
}

/** for the answer: matrices as an object even when only line "0" is there (a list would lose the line numbers) */
function esc_out(array $c): array
{
    $c['matrices'] = (object)$c['matrices'];
    return $c;
}
