<?php
/**
 * trace.php (08-12-2026) — unit traceability of the assembly lines (lib/trace.php).
 *
 * GET ?setup=1                          → { setup, enums, layoutLines, can }
 * GET ?station=CP-MP1&line=2            → the station, today's plan of the line, its open calls, today's counts, last scans
 * GET ?search=CODE                      → the unit / machine with children, parts, history, NG (null = not found)
 * GET ?live=1&line=2[&day=YYYY-MM-DD]   → live view of a line (stations, WIP, open calls with escalation, NG top, last scans)
 * GET ?andon=1                          → open calls of the login's lines with their escalation
 * GET ?kpi=1&start&end                  → KPI Sr 18–22 from the scans of the login's lines
 * GET ?xml=SERIAL                       → the XML of the label station (text/xml)
 * GET ?units=1&line&day[&status]        → units of a day (list)
 * GET ?subplan=1&line&day               → the sub-assembly plans of a line-day, the Assembly plan (one row per model), made per kind
 * POST {action:'subplan', line, day, kinds:{CP:[…],…}} → the supervisor (page "Supervisor desk") or the admin: the kinds sent are replaced
 * POST {action:'setup', stations?, parts?, labels?, esc?, rules?}   → admin: the lists sent are replaced
 * POST {action:'layout', line, from?}   → admin: the stations of a line = the layout (from = copy from another line)
 * POST {action:'do', station, line, …}  → a station action (generate · scan · marry · test · route · rework · label · pack · andon):
 *                                          the admin, or a line login with the page "Station scan" or "Supervisor desk" (or "Live line" for andon) of its line
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/ui.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/trace.php';

header('Content-Type: application/json; charset=utf-8');
$isAdmin = !$me || ($me['role'] ?? '') === 'admin';
/** 08-12-2026: the supervisor — a management login with the page "Supervisor desk" (trsup) — or the admin */
function tr_is_sup(?array $me, bool $isAdmin): bool { return $isAdmin || (($me['role'] ?? '') === 'management' && in_array('trsup', tr_own_pages($me), true)); }

function tr_own_pages(?array $me): array
{
    $own = array_values(array_map('strval', (array)($me['pages'] ?? [])));
    if (!$own) {
        $mv = ui_clean(store_read('ui_settings'))['management']['pages'] ?? [];
        $own = array_values(array_map(fn($p) => (string)$p['id'], array_filter($mv, fn($p) => !empty($p['on']))));
    }
    return $own;
}
function tr_lines_of(?array $me): array
{
    $a = $GLOBALS['EMS_LINES_ALLOWED'] ?? null;
    return $a === null ? [1, 2, 3, 4] : array_map('intval', $a);
}
function tr_send(array $j): void { store_send(json_encode($j, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE)); exit; }

$raw = $_SERVER['REQUEST_METHOD'] === 'POST' ? file_get_contents('php://input') : null;
$body = $raw !== null ? json_decode((string)$raw, true) : null;
if ($_SERVER['REQUEST_METHOD'] === 'POST' && !is_array($body)) store_fail(400, 'JSON body expected');
$ymd = '/^\d{4}-\d{2}-\d{2}$/';

try {
    if ($body === null) {
        if (isset($_GET['setup'])) {
            $s = tr_setup();
            if (!$isAdmin) $s['stations'] = array_values(array_filter($s['stations'], fn($x) => auth_line_ok($x['line'])));
            if (!$isAdmin) unset($s['esc']);
            tr_send(['setup' => $s, 'enums' => ['zones' => TR_ZONES, 'mes' => TR_MES, 'kinds' => TR_KINDS, 'parts' => TR_PARTS, 'tests' => TR_TESTS, 'andon' => TR_ANDON, 'depts' => TR_DEPTS, 'dtypes' => TR_DTYPES],
                'can' => ['setup' => $isAdmin], 'now' => tr_now(), 'db' => tr_db_file() === ':memory:' ? 'memory' : basename(tr_db_file())]);
        }
        if (isset($_GET['station'])) {
            $line = (int)($_GET['line'] ?? 0);
            if (!auth_line_ok($line)) store_fail(403, "This login cannot use Line $line.");
            $setup = tr_setup();
            $st = tr_station($setup, $line, (string)$_GET['station']);
            if (!$st) store_fail(404, 'This station is not set up on Line ' . $line . ' (Traceability setup).');
            $a = tr_db();
            $day = tr_today();
            $cnt = [];
            foreach (tr_q($a, "SELECT result, COUNT(*) n FROM tr_event WHERE line = ? AND station = ? AND substr(at, 1, 10) = ? AND kind NOT IN ('PART', 'SWAP', 'REWORK_IN') GROUP BY result", [$line, $st['code'], $day]) as $r) $cnt[$r['result']] = (int)$r['n'];
            $last = tr_q($a, 'SELECT at, serial, kind, result, info FROM tr_event WHERE line = ? AND station = ? ORDER BY id DESC LIMIT 12', [$line, $st['code']]);
            foreach ($last as &$e) $e['info'] = $e['info'] ? json_decode($e['info'], true) : null;
            unset($e);
            $made = [];
            if ($st['mes'] === 'QR_GEN') foreach (tr_q($a, 'SELECT model, COUNT(*) n FROM tr_unit WHERE line = ? AND kind = ? AND substr(born_at, 1, 10) = ? GROUP BY model', [$line, $st['gen'], $day]) as $r) $made[$r['model']] = (int)$r['n'];
            $andon = array_values(array_filter(tr_andons($a, $setup, [$line]), fn($x) => $x['station'] === $st['code']));
            $dbOk = (bool)tr_one($a, 'SELECT 1 ok');
            tr_send(['health' => ['db' => $dbOk, 'dbFile' => basename(tr_db_file()), 'server' => tr_now()], 'station' => $st, 'plan' => $st['mes'] === 'QR_GEN' ? ($gp = tr_gen_plan($line, $st['gen']))['rows'] : tr_plan_merged($line), 'planSrc' => $st['mes'] === 'QR_GEN' ? $gp['src'] : 'assembly', 'made' => (object)$made, 'today' => $cnt, 'last' => $last, 'andon' => $andon,
                'enums' => ['andon' => TR_ANDON, 'depts' => TR_DEPTS, 'dtypes' => TR_DTYPES, 'kinds' => TR_KINDS], 'now' => tr_now()]);
        }
        if (isset($_GET['search'])) {
            $r = tr_search((string)$_GET['search']);
            if ($r && !auth_line_ok((int)$r['unit']['line'])) $r = null;
            tr_send(['found' => $r !== null, 'r' => $r]);
        }
        if (isset($_GET['live'])) {
            $line = (int)($_GET['line'] ?? 0);
            if (!auth_line_ok($line)) store_fail(403, "This login cannot see Line $line.");
            $day = (string)($_GET['day'] ?? '');
            tr_send(tr_live($line, preg_match($ymd, $day) ? $day : null));
        }
        if (isset($_GET['andon'])) {
            $setup = tr_setup();
            tr_send(['andon' => tr_andons(tr_db(), $setup, tr_lines_of($me)), 'now' => tr_now()]);
        }
        if (isset($_GET['kpi'])) {
            $start = (string)($_GET['start'] ?? ''); $end = (string)($_GET['end'] ?? '');
            if (!preg_match($ymd, $start) || !preg_match($ymd, $end)) store_fail(400, 'start and end must be YYYY-MM-DD');
            $lines = isset($_GET['lines']) ? array_values(array_filter(array_map('intval', explode(',', (string)$_GET['lines'])), 'auth_line_ok')) : tr_lines_of($me);
            tr_send(['kpi' => tr_kpi($lines, $start, $end), 'lines' => $lines]);
        }
        if (isset($_GET['xml'])) {
            $a = tr_db();
            $m = tr_resolve($a, (string)$_GET['xml']);
            if (!$m || !auth_line_ok((int)$m['line'])) store_fail(404, 'Not found');
            $e = tr_one($a, "SELECT info FROM tr_event WHERE serial = ? AND kind = 'LABEL' AND result = 'OK' ORDER BY id DESC LIMIT 1", [$m['serial']]);
            if (!$e) store_fail(404, 'No label printed yet');
            header('Content-Type: text/xml; charset=utf-8');
            echo (string)(json_decode((string)$e['info'], true)['xml'] ?? '');
            exit;
        }
        if (isset($_GET['units'])) {
            $line = (int)($_GET['line'] ?? 0); $day = (string)($_GET['day'] ?? tr_today());
            if (!auth_line_ok($line) || !preg_match($ymd, $day)) store_fail(400, 'line and day needed');
            $p = [$line, $day]; $w = '';
            if (!empty($_GET['status'])) { $w = ' AND status = ?'; $p[] = strtoupper((string)$_GET['status']); }
            tr_send(['units' => tr_q(tr_db(), "SELECT * FROM tr_unit WHERE line = ? AND substr(born_at, 1, 10) = ?$w ORDER BY born_at DESC LIMIT 3000", $p)]);
        }
        if (isset($_GET['subplan'])) {
            $line = (int)($_GET['line'] ?? 0); $day = (string)($_GET['day'] ?? tr_today());
            if (!auth_line_ok($line) || !preg_match($ymd, $day)) store_fail(400, 'line and day needed');
            $made = [];
            foreach (tr_q(tr_db(), 'SELECT kind, model, COUNT(*) n FROM tr_unit WHERE line = ? AND substr(born_at, 1, 10) = ? GROUP BY kind, model', [$line, $day]) as $r) $made[$r['kind']][$r['model']] = (int)$r['n'];
            tr_send(['sub' => tr_subplan_get($line, $day), 'assembly' => tr_plan_merged($line, $day), 'made' => (object)$made, 'kinds' => TR_KINDS, 'can' => tr_is_sup($me, $isAdmin), 'day' => $day, 'now' => tr_now()]);
        }
        store_fail(400, 'Nothing asked');
    }

    $act = (string)($body['action'] ?? '');
    if ($act === 'setup' || $act === 'layout') {
        if (!$isAdmin) store_fail(403, 'Only the admin changes the traceability setup.');
        if ($act === 'layout') {
            $line = (int)($body['line'] ?? 0); $from = (int)($body['from'] ?? 0);
            if ($line < 1 || $line > 20) store_fail(400, 'Line must be 1 … 20');
            $cur = tr_setup();
            $rows = $from ? array_map(fn($s) => tr_station_clean(['line' => $line] + $s), array_values(array_filter($cur['stations'], fn($s) => $s['line'] === $from))) : tr_layout_stations($line);
            if (!$rows) store_fail(400, "Line $from has no stations to copy");
            $all = array_merge(array_values(array_filter($cur['stations'], fn($s) => $s['line'] !== $line)), $rows);
            store_update('trace_setup', fn(array $d) => ['stations' => $all] + $d, []);
            tr_send(['ok' => true, 'setup' => tr_setup()]);
        }
        $new = [];
        $map = ['stations' => 'tr_station_clean', 'parts' => 'tr_part_rule_clean', 'labels' => 'tr_label_clean', 'esc' => 'tr_esc_clean'];
        foreach ($map as $k => $fn) {
            if (!array_key_exists($k, $body)) continue;
            if (!is_array($body[$k]) || count($body[$k]) > 3000) store_fail(400, "$k must be a list (up to 3000 rows)");
            $rows = []; $seen = [];
            foreach (array_values($body[$k]) as $i => $r) {
                try { $x = $fn((array)$r); } catch (InvalidArgumentException $e) { store_fail(400, ucfirst($k) . ' row ' . ($i + 1) . ': ' . $e->getMessage()); }
                if ($k === 'stations') { $key = $x['line'] . '|' . $x['code']; if (isset($seen[$key])) store_fail(400, "Station {$x['code']} is twice on Line {$x['line']}"); $seen[$key] = 1; }
                $rows[] = $x;
            }
            $new[$k] = $rows;
        }
        if (array_key_exists('rules', $body)) $new['rules'] = tr_rules_clean($body['rules']);
        if (!$new) store_fail(400, 'Nothing to save');
        store_update('trace_setup', function (array $d) use ($new) {
            if (!isset($d['stations']) && !isset($new['stations'])) $d['stations'] = tr_layout_stations(2);   // the first save keeps the layout
            return $new + $d;
        }, []);
        tr_send(['ok' => true, 'setup' => tr_setup()]);
    }
    if ($act === 'subplan') {   // 08-12-2026: the supervisor's sub-assembly plan of a line-day
        if (!tr_is_sup($me, $isAdmin)) store_fail(403, 'Only the supervisor (page "Supervisor desk") or the admin enters the sub-assembly plan.');
        $line = (int)($body['line'] ?? 0); $day = (string)($body['day'] ?? '');
        if (!auth_line_ok($line)) store_fail(403, "This login cannot use Line $line.");
        if (!preg_match($ymd, $day)) store_fail(400, 'day must be YYYY-MM-DD');
        if (!is_array($body['kinds'] ?? null)) store_fail(400, 'kinds must be a list per sub-assembly');
        $who = (string)($me['display'] ?? $me['user'] ?? 'admin');
        tr_send(['ok' => true, 'sub' => tr_subplan_save($line, $day, $body['kinds'], $who)]);
    }
    if ($act === 'do') {
        $line = (int)($body['line'] ?? 0);
        if (!auth_line_ok($line)) store_fail(403, "This login cannot use Line $line.");
        if (!$isAdmin) {
            $own = tr_own_pages($me);
            $isAndon = ($body['do'] ?? '') === 'andon';
            if (($me['role'] ?? '') !== 'management' || !(in_array('station', $own, true) || in_array('trsup', $own, true) || ($isAndon && (in_array('trlive', $own, true) || in_array('mntsys', $own, true) || in_array('maint', $own, true)))))
                store_fail(403, 'This login may not scan at the stations (Setup → Users: give it the page "Station scan").');
        }
        $in = $body; $in['action'] = (string)($body['do'] ?? '');
        $who = (string)($me['display'] ?? $me['user'] ?? 'cli');
        $op = tr_txt($body['operator'] ?? '', 30);
        $res = tr_action($in, $op !== '' ? "$op ($who)" : $who);
        if (!empty($res['serial'])) $res['path'] = tr_route($line, (string)$res['serial']);   // 08-12-2026: where the unit has been
        tr_send($res + ['now' => tr_now()]);
    }
    store_fail(400, 'Unknown action');
} catch (InvalidArgumentException $e) {
    store_fail(400, $e->getMessage());
} catch (RuntimeException $e) {
    store_fail(500, $e->getMessage());
} catch (Throwable $e) {
    store_fail(500, 'Traceability error: ' . $e->getMessage());
}
