<?php
// php tests/kpi_test.php — KPI setup, entries and model mapping of lib/kpi.php (05-12-2026), without a server or database.
declare(strict_types=1);
require_once __DIR__ . '/../lib/kpi.php';
$fail = 0;
function ok(string $t, bool $c, $x = null) { global $fail; echo ($c ? 'ok   ' : 'FAIL ') . $t . ($c ? '' : ' → ' . json_encode($x)) . "\n"; if (!$c) $fail++; }
function throws(callable $f): string { try { $f(); return ''; } catch (InvalidArgumentException $e) { return $e->getMessage(); } }

ok('38 KPIs, no id twice', count(KPI_IDS) === 38 && count(array_unique(KPI_IDS)) === 38, count(KPI_IDS));
foreach (KPI_COLLECTIONS as $c => $d) ok("entry list $c belongs to a KPI page", in_array($d['page'], ['kpiprod', 'kpiline', 'kpiqual', 'kpitest', 'kpiman', 'kpimnt', 'kpisap'], true), $d['page']);

// an entry row
$r = kpi_clean_rec('manpower', ['date' => '2026-12-04', 'line' => '2', 'shift' => 'A', 'planned' => '100', 'present' => '93', 'otHrs' => '12.5', 'note' => '<b>ok</b>', 'junk' => 'x']);
ok('manpower row: numbers, text cleaned, unknown field left out', $r === ['date' => '2026-12-04', 'line' => 2, 'shift' => 'A', 'planned' => 100, 'present' => 93, 'otHrs' => 12.5, 'note' => 'ok'], $r);
ok('a needed field missing is refused with its name', throws(fn() => kpi_clean_rec('manpower', ['date' => '2026-12-04', 'line' => 1, 'present' => 3])) === 'Planned headcount is needed');
ok('a number below 0 is refused', str_contains(throws(fn() => kpi_clean_rec('manpower', ['date' => '2026-12-04', 'line' => 1, 'planned' => -1, 'present' => 1])), 'must be from 0'));
ok('a choice not in the list is refused', str_contains(throws(fn() => kpi_clean_rec('tests', ['date' => '2026-12-04', 'line' => 1, 'serial' => 'S1', 'test' => 'X-ray', 'result' => 'Pass'])), 'must be one of'));
ok('a time must be HH:MM', throws(fn() => kpi_clean_rec('breakdown', ['date' => '2026-12-04', 'line' => 1, 'machine' => 'M1', 'reason' => 'x', 'start' => '9am', 'end' => '10:00'])) === 'Stopped at must be a time HH:MM');
ok('no date / no line is refused', throws(fn() => kpi_clean_rec('fg', ['line' => 1])) === 'Date is needed' && throws(fn() => kpi_clean_rec('fg', ['date' => '2026-12-04', 'line' => 0])) === 'Line is needed');
ok('an unknown entry list is refused', throws(fn() => kpi_clean_rec('salary', ['date' => '2026-12-04', 'line' => 1])) === 'unknown entry list');

// keeping rows
$rows = ['a' => ['id' => 'a', 'date' => '2020-01-01', 'line' => 1], 'b' => ['id' => 'b', 'date' => '2026-12-01', 'line' => 1]];
$out = kpi_rows_put($rows, ['id' => 'c', 'date' => '2026-12-04', 'line' => 2], '2026-12-05');
ok('saving a row drops entries older than the keep time, keeps the rest', array_keys($out) === ['b', 'c'], array_keys($out));
ok('a new id: 12 hex characters', (bool)preg_match('/^[a-f0-9]{12}$/', kpi_new_id()));

// setup
$s = kpi_setup_clean(['kpis' => ['ole' => ['on' => true, 'target' => '85', 'owner' => 'Prod head'], 'absent' => ['on' => false], 'nope' => ['on' => true]],
    'masters' => ['shifts' => [['code' => 'A', 'start' => '08:00', 'end' => '16:30', 'breakMin' => 45], ['code' => 'B', 'start' => 'bad', 'end' => '01:00']], 'unknown' => [['x' => 1]]],
    'alias' => ['1005 NNNHS' => 'RMSA1005REALME', ' ' => 'x', 'same' => 'same'], 'entry' => ['freeText' => 0]]);
ok('setup: KPI on / target / owner kept, an unknown KPI left out', $s['kpis'] === ['ole' => ['on' => true, 'target' => 85.0, 'owner' => 'Prod head'], 'absent' => ['on' => false]], $s['kpis']);
ok('setup: a master row that does not fit is left out, an unknown master too', $s['masters'] === ['shifts' => [['code' => 'A', 'start' => '08:00', 'end' => '16:30', 'breakMin' => 45]]], $s['masters']);
ok('setup: alias without empty / same names', $s['alias'] === ['1005 NNNHS' => 'RMSA1005REALME'], $s['alias']);
ok('setup: typing a new defect is off unless the admin allows it', $s['entry'] === ['freeText' => false]);

// model mapping at read time
$ix = kpi_alias_index(['1005 NNNHS' => 'RMSA1005REALME', 'wtt90udx/gtd' => 'WTT90UDX/BKGR4KGTD']);
$e = ['date' => '2026-11-16', 'line' => 1, 'rework' => [['station' => 'FQC', 'model' => '1005  nnnhs ', 'reason' => 'Scratch', 'qty' => 2], ['model' => 'WTT70DLIM5', 'qty' => 1]],
    'losses' => [['model' => 'WTT90UDX/GTD', 'reason' => 'Breakdown', 'min' => 5]], 'note' => 'x'];
$m = kpi_alias_entry($e, $ix);
ok('a mapped name shows as the MES model, the written name kept beside it (case and spaces ignored)', $m['rework'][0]['model'] === 'RMSA1005REALME' && $m['rework'][0]['modelWritten'] === '1005  nnnhs ', $m['rework'][0]);
ok('a name that is already right stays as it is', $m['rework'][1] === ['model' => 'WTT70DLIM5', 'qty' => 1], $m['rework'][1]);
ok('loss rows are mapped too', $m['losses'][0]['model'] === 'WTT90UDX/BKGR4KGTD');
ok('no mapping: the entry is unchanged', kpi_alias_entry($e, []) === $e);

// the schema the screens use
$sc = kpi_schema();
ok('schema: every entry list and master with its fields', isset($sc['collections']['tests']['fields'][0]['k'], $sc['masters']['stations']['fields']) && count($sc['kpis']) === 38);

// menu folders: the KPI folder is added to folders saved before it existed
$GLOBALS['EMS_NO_DB'] = true;
require_once __DIR__ . '/../lib/ui.php';
$f = ui_folders([['name' => 'Overview', 'ids' => ['dash']], ['name' => 'Reports', 'ids' => ['reports']]]);
$kf = array_values(array_filter($f, fn($x) => $x['name'] === 'KPI'));
ok('saved folders without "KPI": a KPI folder with the KPI pages and the Maintenance page and the maintenance / manpower systems', count($kf) === 1 && $kf[0]['ids'] === ['maint', 'kpiprod', 'kpiline', 'kpiqual', 'kpitest', 'kpiman', 'kpimnt', 'kpisap', 'mntsys', 'escdash', 'mpwsys', 'kpisetup', 'escsetup'], $kf);
$d = ui_folders(null);
ok('standard folders: KPI after Quality', array_column($d, 'name')[5] === 'KPI', array_column($d, 'name'));

echo $fail ? "$fail FAILED\n" : "ALL OK\n";
// 26-12-2026: Man / Station filled and kept by a login
ok('the page Man / Station fills the people per station, and only that', kpi_pages_fill(['mpstation'], 'deploy') && !kpi_pages_fill(['mpstation'], 'manpower') && !kpi_pages_fill(['mpstation'], 'breakdown'));
ok('the KPI page and the work page as before', kpi_pages_fill(['kpiman'], 'deploy') && kpi_pages_fill(['mpwsys'], 'manpower') && kpi_pages_fill(['mntsys'], 'breakdown') && !kpi_pages_fill(['live'], 'deploy'));
$cur = [['line' => 1, 'code' => 'A', 'name' => 'a'], ['line' => 2, 'code' => 'A', 'name' => 'b'], ['code' => 'Z', 'name' => 'every']];
$l1 = fn(int $l) => $l === 1;
ok('a login changes the stations of its line, the others stay', kpi_stations_merge($cur, [['line' => 1, 'code' => 'B', 'name' => 'n']], $l1) === [$cur[1], $cur[2], ['line' => 1, 'code' => 'B', 'name' => 'n']]);
ok('another line / no line / an empty list is refused', throws(fn() => kpi_stations_merge($cur, [['line' => 2, 'code' => 'B']], $l1)) !== '' && throws(fn() => kpi_stations_merge($cur, [['code' => 'B']], $l1)) !== '' && throws(fn() => kpi_stations_merge($cur, [], $l1)) !== '');
ok('Man / Station: only the logins it is given to', !kpi_ms_login('management', []) && kpi_ms_login('management', [], ['mpstation']) && !kpi_ms_login('management', ['daily', 'live']) && kpi_ms_login('management', ['mpstation']) && kpi_ms_login('management', ['budget', 'mpstation']));
ok('not the TV, KPI only, Budget only, CCM only', !kpi_ms_login('tv', []) && !kpi_ms_login('management', ['kpionly', 'kpiall', 'mpstation']) && !kpi_ms_login('management', ['bdlive', 'budget', 'bdentry']) && !kpi_ms_login('management', ['ccm']));
$m = fn(string $s, int $a) => ['date' => '2026-12-26', 'line' => 1, 'station' => $s, 'actual' => $a];
$p1 = kpi_deploy_put([], [$m('A', 1), $m('B', 2)], '2026-12-26'); $p2 = kpi_deploy_put($p1, [$m('A', 3), $m('C', 1)], '2026-12-26');
ok('one save for all stations; saved again the same station is changed, not doubled', count($p1) === 2 && count($p2) === 3 && array_keys($p1) === array_slice(array_keys($p2), 0, 2) && $p2[array_key_first($p1)]['actual'] === 3, $p2);

exit($fail ? 1 : 0);
