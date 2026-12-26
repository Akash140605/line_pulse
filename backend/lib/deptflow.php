<?php
/**
 * deptflow.php (26-12-2026, plant: "ek jagah se attendance sheet upload hogi, department apne users dekhega daily basis pr, kis user
 * ko kitne department dene hain uska management, department bande transfer kren"): the pure parts of the department flow.
 *   store budget_access  { users: { login: { depts: [ids], by, at } }, log }          which departments a login looks after (admin)
 *   store budget_flow    { req: { id: {...} }, checks: { 'date|dept': {...} } }       transfer requests, a day checked by its department
 * A transfer: the sending department asks → the receiving department accepts (or refuses) → only then the person moves,
 * with the date and the reason. The admin / budget login can receive for a department; a login that looks after both moves at once.
 */
declare(strict_types=1);
const DF_ID = '/^[A-Za-z0-9_-]{1,30}$/';
const DF_REQ_MAX = 3000;

/** a list of department ids, cleaned */
function df_ids($a): array { return array_values(array_unique(array_filter(array_map('strval', array_slice((array)$a, 0, 200)), fn($x) => (bool)preg_match(DF_ID, $x)))); }

/** the departments a login looks after */
function df_depts(array $access, string $user): array { return $user === '' ? [] : df_ids($access['users'][$user]['depts'] ?? []); }

/** the department of a person on a date: the transfer in force that day, else the one now (utils/attRegister.js deptOn) */
function df_dept_on(array $p, string $date): string
{
    $mv = array_values(array_filter((array)($p['moves'] ?? []), fn($m) => is_array($m) && !empty($m['date'])));
    if (!$mv) return (string)($p['bd'] ?? '');
    usort($mv, fn($a, $b) => strcmp((string)$a['date'], (string)$b['date']));
    $bd = null;
    foreach ($mv as $m) if ((string)$m['date'] <= $date) $bd = (string)($m['to'] ?? '');
    return $bd ?? (string)($mv[0]['from'] ?? '');
}

/** people moved to a department: only those still in $from ('' = whatever department) → [people, codes moved] */
function df_move(array $P, array $codes, ?string $from, string $to, string $date, string $why, string $by, string $now): array
{
    $done = [];
    foreach ($codes as $c) {
        $p = $P[$c] ?? null;
        if (!is_array($p) || ($p['act'] ?? true) === false) continue;
        $bd = (string)($p['bd'] ?? '');
        if ($bd === $to || ($from !== null && $bd !== $from)) continue;
        if ($bd !== '') $p['moves'] = array_slice(array_merge((array)($p['moves'] ?? []), [['from' => $bd, 'to' => $to, 'date' => $date, 'why' => $why, 'by' => $by, 'at' => $now]]), -30);
        $P[$c] = array_merge($p, ['bd' => $to, 'by' => $by, 'at' => $now]);
        $done[] = (string)$c;
    }
    return [$P, $done];
}

/** the people a login sees in a month: the days they were in its departments, their day cells (no money); [] = nobody */
function df_people(array $P, array $rows, array $dates, array $mine, string $today): array
{
    $cells = [];
    foreach ($rows as $r) if (is_array($r)) $cells[(string)$r[0]] = $r;
    $out = [];
    foreach ($P as $c => $p) {
        if (!is_array($p)) continue;
        $c = (string)$c; $now = in_array(df_dept_on($p, $today), $mine, true);
        $r = $cells[$c] ?? null; $x = []; $bd = []; $any = false;
        foreach ($dates as $i => $d) {
            $on = df_dept_on($p, $d); $ok = in_array($on, $mine, true);
            $bd[] = $ok ? $on : ''; $x[] = $ok && $r ? ($r[9][$i] ?? null) : null;
            if ($ok && ($r[9][$i] ?? null)) $any = true;
        }
        $left = ($p['act'] ?? true) === false;
        if ($left ? !$any : !$now && !$any && !in_array((string)($p['bd'] ?? ''), $mine, true)) continue;
        $out[] = ['c' => $c, 'n' => (string)($p['name'] ?? ''), 'co' => (string)($p['company'] ?? ''), 'g' => (string)($p['desig'] ?? ''), 'cat' => (string)($p['cat'] ?? ''),
            'bd' => (string)($p['bd'] ?? ''), 'left' => $left, 'd' => $bd, 'x' => $x];
    }
    return $out;
}

/** the transfer requests a login may see: from or to its departments (newest first, the last 200); $mine null = all */
function df_reqs(array $req, ?array $mine): array
{
    $l = array_values(array_filter($req, fn($r) => is_array($r) && ($mine === null || in_array($r['from'] ?? '', $mine, true) || in_array($r['to'] ?? '', $mine, true))));
    usort($l, fn($a, $b) => strcmp((string)($b['at'] ?? ''), (string)($a['at'] ?? '')));
    return array_slice($l, 0, 200);
}

/** may this login answer a waiting request: accept / reject = the receiving side, cancel = the sending side; $mine null = all */
function df_may(array $r, string $do, ?array $mine): bool
{
    if (($r['status'] ?? '') !== 'wait') return false;
    if ($mine === null) return true;
    return $do === 'cancel' ? in_array($r['from'] ?? '', $mine, true) : in_array($r['to'] ?? '', $mine, true);
}
