<?php
/**
 * kpi.php (05-12-2026) — KPI setup, masters, model mapping and the entries of the KPI pages (lib/kpi.php).
 *
 * GET                                  → { setup, schema, can: {setup, fill: [collections this login may fill]} }
 * GET ?rec=manpower,deploy&start&end   → { rows: { manpower: [...], deploy: [...] } }   (the login's lines only)
 * GET ?names=1&start&end               → { names: [{name, rows, qty, kinds, lines, first, last}] }  every model name written on
 *                                         the quality / loss rows (as written), for the model mapping (admin)
 * POST {action:'setup', kpis, entry}                → admin: on / target / owner of every KPI, entry rules
 * POST {action:'master', name, rows}                → admin: one master list (replaced)
 * POST {action:'alias', alias}                      → admin: the whole model mapping (replaced)
 * POST {action:'rec', c, row}                       → one entry (row.id = change that row, none = a new row)
 * POST {action:'recDel', c, id}                     → removes one entry
 * POST { action: 'recs', c: 'deploy', rows }  → the people of every station of a line-day in one save (26-12-2026)
 * POST { action: 'recs', c: 'sapord'|'scrap'|'fg'|'spares', rows } → the rows of a day in one save (26-12-2026, Maintenance & SAP entry)
 * Entries: the admin, or a line login the admin allowed to fill entries (Users & logins) that has the KPI page of that
 * entry, for its own lines. Kept in the app store (backend/data + SQL Server app DB) — the line databases are not touched.
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/ui.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/kpi.php';

header('Content-Type: application/json; charset=utf-8');
$isAdmin = !$me || ($me['role'] ?? '') === 'admin';   // no login = command line (tests)

/** the pages of this login (its own list, else the pages ticked in Setup → Management view) */
function kpi_own_pages(?array $me): array
{
    $own = array_values(array_map('strval', (array)($me['pages'] ?? [])));
    if (!$own) {
        $mv = ui_clean(store_read('ui_settings'))['management']['pages'] ?? [];
        $own = array_values(array_map(fn($p) => (string)$p['id'], array_filter($mv, fn($p) => !empty($p['on']) && $p['id'] !== 'mpstation')));   // 28-12-2026: Man / Station by its own tick
    }
    if (in_array('maint', $own, true)) $own = array_values(array_unique(array_merge($own, ['kpimnt', 'mntsys'])));   // 11-12-2026: the Maintenance page = KPI · Maintenance + Maintenance system
    if (in_array('mntsap', $own, true)) $own = array_values(array_unique(array_merge($own, ['kpisap'])));   // 28-12-2026: SAP entry fills the SAP KPIs
    return $own;
}

/** may this login fill the entries of a collection */
function kpi_may_fill(?array $me, bool $isAdmin, string $coll): bool
{
    if ($isAdmin) return true;
    if ($coll === 'deploy' && $me && kpi_ms_login((string)($me['role'] ?? ''), array_map('strval', (array)($me['pages'] ?? [])), array_map('strval', (array)($me['rights'] ?? [])))) return true;   // 28-12-2026: the logins given Man / Station
    if (!$me || ($me['role'] ?? '') !== 'management' || empty($me['oleEdit'])) return false;
    return kpi_pages_fill(kpi_own_pages($me), $coll);   // the KPI page, its work page (08-12-2026), Man / Station for deploy (26-12-2026)
}

/** 26-12-2026: may this login change the station list (names, standard manpower) of its lines — every login that gets Man / Station */
function kpi_may_stations(?array $me, bool $isAdmin): bool
{
    if ($isAdmin) return true;
    return $me && kpi_ms_login((string)($me['role'] ?? ''), array_map('strval', (array)($me['pages'] ?? [])), array_map('strval', (array)($me['rights'] ?? [])));
}

const KPI_MANY = ['sapord', 'scrap', 'fg', 'spares'];   // entry lists that take many rows in one save (deploy has its own rule)
const KPI_MNT_MASTERS = ['machines', 'pmplan', 'spareparts', 'pmchecks'];

function kpi_setup_read(): array { return kpi_setup_clean(store_read('kpi_setup', [])); }

$raw = $_SERVER['REQUEST_METHOD'] === 'POST' ? file_get_contents('php://input') : null;
$body = $raw !== null ? json_decode((string)$raw, true) : null;
if ($_SERVER['REQUEST_METHOD'] === 'POST' && !is_array($body)) store_fail(400, 'JSON body expected');

$ymd = '/^\d{4}-\d{2}-\d{2}$/';

if ($body === null) {
    if (isset($_GET['rec'])) {
        $start = (string)($_GET['start'] ?? ''); $end = (string)($_GET['end'] ?? '');
        if (!preg_match($ymd, $start) || !preg_match($ymd, $end)) store_fail(400, 'start and end must be YYYY-MM-DD');
        $out = [];
        foreach (array_slice(array_unique(explode(',', (string)$_GET['rec'])), 0, 20) as $c) {
            if (!isset(KPI_COLLECTIONS[$c])) continue;
            $rows = [];
            foreach ((store_read('kpi_rec_' . $c, ['rows' => []])['rows'] ?? []) as $r) {
                if (!is_array($r) || ($r['date'] ?? '') < $start || ($r['date'] ?? '') > $end || !auth_line_ok((int)($r['line'] ?? 0))) continue;
                $rows[] = $r;
            }
            usort($rows, fn($a, $b) => strcmp((string)$b['date'] . (string)($b['at'] ?? ''), (string)$a['date'] . (string)($a['at'] ?? '')));
            $out[$c] = $rows;
        }
        store_send(json_encode(['rows' => (object)$out], JSON_UNESCAPED_UNICODE));
        exit;
    }
    if (isset($_GET['names'])) {
        if (!$isAdmin) store_fail(403, 'Only the admin maps model names.');
        $start = (string)($_GET['start'] ?? '0000-01-01'); $end = (string)($_GET['end'] ?? '9999-12-31');
        if (!preg_match($ymd, $start) || !preg_match($ymd, $end)) store_fail(400, 'start and end must be YYYY-MM-DD');
        $seen = [];
        foreach ((store_read('ole_hourly', ['entries' => []])['entries'] ?? []) as $e) {
            $d = (string)($e['date'] ?? ''); $ln = (string)($e['line'] ?? '');
            if ($d < $start || $d > $end) continue;
            foreach (['rework', 'rejects', 'losses', 'stops'] as $kind) foreach ((array)($e[$kind] ?? []) as $r) {
                $m = trim((string)($r['model'] ?? '')); if ($m === '') continue;
                $s = $seen[$m] ?? ['name' => $m, 'rows' => 0, 'qty' => 0, 'kinds' => [], 'lines' => [], 'days' => [], 'first' => $d, 'last' => $d];
                $s['rows']++; $s['qty'] += (int)($r['qty'] ?? 0);
                $s['kinds'][$kind] = true; $s['lines'][$ln] = true; $s['days'][$d . '|' . $ln] = true;
                if ($d < $s['first']) $s['first'] = $d;
                if ($d > $s['last']) $s['last'] = $d;
                $seen[$m] = $s;
            }
        }
        $names = array_map(function ($s) {
            $days = array_keys($s['days']); sort($days);
            return ['name' => $s['name'], 'rows' => $s['rows'], 'qty' => $s['qty'], 'kinds' => array_keys($s['kinds']), 'lines' => array_map('strval', array_keys($s['lines'])),
                'first' => $s['first'], 'last' => $s['last'], 'days' => array_slice($days, -40)];
        }, array_values($seen));
        usort($names, fn($a, $b) => $b['rows'] <=> $a['rows']);
        store_send(json_encode(['names' => $names], JSON_UNESCAPED_UNICODE));
        exit;
    }
    $fill = array_values(array_filter(array_keys(KPI_COLLECTIONS), fn($c) => kpi_may_fill($me, $isAdmin, $c)));
    store_send(json_encode(['setup' => kpi_setup_out(kpi_setup_read()), 'schema' => kpi_schema(), 'can' => ['setup' => $isAdmin, 'fill' => $fill, 'mntMasters' => $isAdmin || in_array('breakdown', $fill, true), 'stations' => kpi_may_stations($me, $isAdmin)]], JSON_UNESCAPED_UNICODE));
    exit;
}

$action = (string)($body['action'] ?? '');
$who = (string)($me['user'] ?? 'admin');
$now = ems_now();

if (in_array($action, ['setup', 'master', 'alias'], true)) {
    // 11-12-2026: the maintenance login (Maintenance page + fill entries) keeps its own masters: machines, PM plan, critical spares
    $mntMaster = $action === 'master' && in_array((string)($body['name'] ?? ''), KPI_MNT_MASTERS, true) && kpi_may_fill($me, $isAdmin, 'breakdown');
    $stMaster = !$isAdmin && $action === 'master' && (string)($body['name'] ?? '') === 'stations' && kpi_may_stations($me, $isAdmin);   // 26-12-2026: its own lines only
    if (!$isAdmin && !$mntMaster && !$stMaster) store_fail(403, 'Only the admin can change the KPI setup.');
    try {
        $saved = store_update('kpi_setup', function (array $d) use ($action, $body, $who, $now, $stMaster) {
            $s = kpi_setup_clean($d);
            if ($action === 'setup') {
                $s['kpis'] = kpi_setup_clean(['kpis' => $body['kpis'] ?? []])['kpis'];
                if (isset($body['entry'])) $s['entry'] = ['freeText' => !empty($body['entry']['freeText'])];
            } elseif ($action === 'master') {
                $name = (string)($body['name'] ?? '');
                if (!isset(KPI_MASTERS[$name])) throw new InvalidArgumentException('unknown master list');
                $rows = [];
                foreach (array_slice((array)($body['rows'] ?? []), 0, KPI_MASTER_MAX) as $i => $r) {
                    if (!is_array($r)) continue;
                    try { $c = kpi_clean_fields(KPI_MASTERS[$name]['fields'], $r); }
                    catch (InvalidArgumentException $e) { throw new InvalidArgumentException('Row ' . ($i + 1) . ': ' . $e->getMessage()); }
                    if ($c) $rows[] = $c;
                }
                if ($stMaster) $rows = kpi_stations_merge($s['masters']['stations'] ?? [], $rows, 'auth_line_ok');
                if ($rows) $s['masters'][$name] = $rows; else unset($s['masters'][$name]);
            } else {
                $s['alias'] = kpi_alias_clean($body['alias'] ?? []);
            }
            $s['by'] = $who; $s['at'] = $now;
            return $s;
        }, []);
    } catch (InvalidArgumentException $e) {
        store_fail(400, $e->getMessage());
    }
    store_send(json_encode(['ok' => true, 'setup' => kpi_setup_out(kpi_setup_clean($saved))], JSON_UNESCAPED_UNICODE));
    exit;
}

if ($action === 'recs') {   // 26-12-2026: the people of every station of a line-day in ONE save (it was one request a station: 100 for a line)
    $cm = (string)($body['c'] ?? '');
    if (in_array($cm, KPI_MANY, true)) {   // 26-12-2026: Maintenance & SAP entry — the rows of a day in one save (row.id = change that row)
        if (!kpi_may_fill($me, $isAdmin, $cm)) store_fail(403, 'This login cannot fill these entries.');
        $in = array_values((array)($body['rows'] ?? []));
        if (!$in || count($in) > 300) store_fail(400, 'From 1 to 300 rows in one save');
        $old = store_read('kpi_rec_' . $cm, ['rows' => []])['rows'] ?? [];
        $list = [];
        foreach ($in as $i => $r) {
            try { $row = kpi_clean_rec($cm, (array)$r); }
            catch (InvalidArgumentException $e) { store_fail(400, 'Row ' . ($i + 1) . ': ' . $e->getMessage()); }
            $id = (string)(((array)$r)['id'] ?? '');
            if ($id !== '' && !isset($old[$id])) store_fail(404, 'Row ' . ($i + 1) . ' is not there any more. Open the page again.');
            if (!auth_line_ok($row['line']) || ($id !== '' && !auth_line_ok((int)($old[$id]['line'] ?? 0)))) store_fail(403, 'This login cannot fill Line ' . $row['line'] . '.');
            $list[] = ['id' => $id !== '' ? $id : kpi_new_id()] + $row + ['by' => $who, 'at' => $now];
        }
        $today = ems_today();
        store_update('kpi_rec_' . $cm, function (array $d) use ($list, $today) { $rows = $d['rows'] ?? []; foreach ($list as $row) $rows = kpi_rows_put($rows, $row, $today); return ['rows' => $rows]; }, ['rows' => []]);
        store_send(json_encode(['ok' => true, 'saved' => count($list)], JSON_UNESCAPED_UNICODE));
        exit;
    }
    if ($cm !== 'deploy') store_fail(400, 'unknown entry list');
    if (!kpi_may_fill($me, $isAdmin, 'deploy')) store_fail(403, 'This login cannot fill Man / Station. The admin can allow it under Users & logins (fill entries + the page Man / Station).');
    $in = (array)($body['rows'] ?? []);
    if (!$in || count($in) > 600) store_fail(400, 'From 1 to 600 stations in one save');
    $list = [];
    foreach (array_values($in) as $i => $r) {
        try { $row = kpi_clean_rec('deploy', (array)$r); }
        catch (InvalidArgumentException $e) { store_fail(400, 'Station ' . ($i + 1) . ': ' . $e->getMessage()); }
        if (!auth_line_ok($row['line'])) store_fail(403, 'This login cannot fill Line ' . $row['line'] . '.');
        $list[] = $row + ['by' => $who, 'at' => $now];
    }
    $today = ems_today();
    store_update('kpi_rec_deploy', fn(array $d) => ['rows' => kpi_deploy_put($d['rows'] ?? [], $list, $today)], ['rows' => []]);
    store_send(json_encode(['ok' => true, 'saved' => count($list)], JSON_UNESCAPED_UNICODE));
    exit;
}

if ($action === 'rec' || $action === 'recDel') {
    $c = (string)($body['c'] ?? '');
    if (!isset(KPI_COLLECTIONS[$c])) store_fail(400, 'unknown entry list');
    if (!kpi_may_fill($me, $isAdmin, $c)) store_fail(403, 'This login cannot fill these entries. The admin can allow it under Users & logins (fill entries + the KPI page).');
    $old = store_read('kpi_rec_' . $c, ['rows' => []])['rows'] ?? [];
    if ($action === 'recDel') {
        $id = (string)($body['id'] ?? '');
        $r = $old[$id] ?? null;
        if (!$r) store_fail(404, 'This entry is not there any more.');
        if (!auth_line_ok((int)($r['line'] ?? 0))) store_fail(403, 'This login cannot change Line ' . (int)$r['line'] . '.');
        store_update('kpi_rec_' . $c, function (array $d) use ($id) { $rows = $d['rows'] ?? []; unset($rows[$id]); return ['rows' => $rows]; }, ['rows' => []]);
        store_send(json_encode(['ok' => true, 'removed' => $id], JSON_UNESCAPED_UNICODE));
        exit;
    }
    try { $row = kpi_clean_rec($c, (array)($body['row'] ?? [])); }
    catch (InvalidArgumentException $e) { store_fail(400, $e->getMessage()); }
    if (!auth_line_ok($row['line'])) store_fail(403, 'This login cannot fill Line ' . $row['line'] . '.');
    $id = (string)($body['row']['id'] ?? '');
    if ($id !== '') {
        if (!preg_match('/^[a-f0-9]{12}$/', $id) || !isset($old[$id])) store_fail(404, 'This entry is not there any more.');
        if (!auth_line_ok((int)($old[$id]['line'] ?? 0))) store_fail(403, 'This login cannot change Line ' . (int)$old[$id]['line'] . '.');
    } else {
        $id = kpi_new_id();
    }
    $row = ['id' => $id] + $row + ['by' => $who, 'at' => $now];
    $today = ems_today();
    store_update('kpi_rec_' . $c, function (array $d) use ($row, $today) { return ['rows' => kpi_rows_put($d['rows'] ?? [], $row, $today)]; }, ['rows' => []]);
    store_send(json_encode(['ok' => true, 'row' => $row], JSON_UNESCAPED_UNICODE));
    exit;
}

store_fail(400, 'action must be setup, master, alias, rec, recs or recDel');
