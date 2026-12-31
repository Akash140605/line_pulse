<?php
/**
 * dept.php (31-12-2026, plant: "ek department ka master manage ho, us department ka jisko login de woh sab manage kare"):
 * the Department Master. Store 'dept_master': { depts: { name: { head, phone, email, target, note, team: [{name, role, phone}],
 * tasks: [{ id, title, owner, every, due, last, done: [{on, by, note}], off }], hide, by, at } }, log }.
 * A name here is the one the screens use (frontend/src/utils/deptDash.js dName).
 */
declare(strict_types=1);
const DP_SAME = ['production' => 'Prod', 'production assy' => 'Prod', 'production assembly' => 'Prod', 'assembly' => 'Prod', 'maintenance' => 'Maint',
    'stores / scm' => 'Kitting Store', 'sqa / purchase' => 'Supplier', 'purchase' => 'Supplier', 'moulding production' => 'Moulding',
    'store moulding' => 'Moulding Store', 'feeding store' => 'Feeding Store'];
const DP_EVERY = ['once', 'day', 'week', 'month'];
function dp_txt($v, int $n): string { return mb_substr(trim(preg_replace('/[\x00-\x1F\x7F\s]+/u', ' ', strip_tags((string)(is_scalar($v) ? $v : '')))), 0, $n); }
function dp_name($d): string
{
    $t = dp_txt($d, 40); $l = mb_strtolower($t);
    if (isset(DP_SAME[$l])) return DP_SAME[$l];
    foreach (['Prod', 'Maint', 'IT', 'Moulding', 'Moulding QA', 'Moulding Store', 'Kitting Store', 'Supplier', 'IQC', 'Sub Assy', 'R&D', 'Outsourcing', 'Logistics', 'Quality', 'PPC', 'Utility', 'Engineering'] as $k) if (mb_strtolower($k) === $l) return $k;
    return $t;
}
/** may this login change this department? admin: every one; a department login: its own only */
function dp_may(?array $me, string $dept): bool
{
    if (!$me || $dept === '') return false;
    if (($me['role'] ?? '') === 'admin') return true;
    return ($me['role'] ?? '') === 'management' && trim((string)($me['dept'] ?? '')) !== '' && strcasecmp(dp_name($me['dept']), dp_name($dept)) === 0;
}
function dp_day($v): string { $s = (string)(is_scalar($v) ? $v : ''); return preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $s, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]) ? $s : ''; }
/** the particulars of a department; what is not sent stays as it is */
function dp_clean(array $in, array $old = []): array
{
    foreach (['head' => 60, 'note' => 300] as $k => $n) if (array_key_exists($k, $in)) $old[$k] = dp_txt($in[$k], $n);
    if (array_key_exists('phone', $in)) $old['phone'] = substr(trim(preg_replace('/[^0-9+ \-]/', '', (string)$in['phone'])), 0, 20);
    if (array_key_exists('email', $in)) { $e = trim((string)$in['email']); if ($e !== '' && !filter_var($e, FILTER_VALIDATE_EMAIL)) throw new InvalidArgumentException('The e-mail address is not right'); $old['email'] = substr($e, 0, 80); }
    if (array_key_exists('target', $in)) {
        $t = $in['target'];
        if ($t === '' || $t === null) $old['target'] = null;
        elseif (!is_numeric($t) || $t < 0 || $t > 1440) throw new InvalidArgumentException('Target: minutes a day, 0 to 1440');
        else $old['target'] = round((float)$t, 1);
    }
    if (array_key_exists('team', $in)) {
        $L = [];
        foreach (array_slice((array)$in['team'], 0, 60) as $p) { $p = (array)$p; $n = dp_txt($p['name'] ?? '', 60); if ($n !== '') $L[] = ['name' => $n, 'role' => dp_txt($p['role'] ?? '', 40), 'phone' => substr(trim(preg_replace('/[^0-9+ \-]/', '', (string)($p['phone'] ?? ''))), 0, 20)]; }
        $old['team'] = $L;
    }
    return $old;
}
/** the next due day of a repeating task: after the day it was done, on its own rhythm ('' = done for good) */
function dp_next(string $due, string $every, string $on): string
{
    if ($every === 'day') return date('Y-m-d', strtotime("$on +1 day"));
    if ($every === 'week') { $d = $due; while ($d <= $on) $d = date('Y-m-d', strtotime("$d +7 days")); return $d; }
    if ($every === 'month') {
        $day = (int)substr($due, 8); $y = (int)substr($due, 0, 4); $m = (int)substr($due, 5, 2); $d = $due;
        while ($d <= $on) { if (++$m > 12) { $m = 1; $y++; } $d = sprintf('%04d-%02d-%02d', $y, $m, min($day, (int)date('t', mktime(0, 0, 0, $m, 1, $y)))); }
        return $d;
    }
    return '';
}
function dp_task(array $in, array $old, string $id, string $today): array
{
    $title = dp_txt($in['title'] ?? $old['title'] ?? '', 120); if ($title === '') throw new InvalidArgumentException('Write the task');
    $ev = (string)($in['every'] ?? $old['every'] ?? 'once'); if (!in_array($ev, DP_EVERY, true)) throw new InvalidArgumentException('How often: once, day, week or month');
    $due = dp_day($in['due'] ?? $old['due'] ?? ''); if ($due === '') $due = $today;
    return ['id' => $id, 'title' => $title, 'owner' => dp_txt($in['owner'] ?? $old['owner'] ?? '', 60), 'every' => $ev, 'due' => $due] + $old;
}
