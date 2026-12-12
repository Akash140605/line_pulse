<?php
/** lib/release.php + admin/release_pull.php (10-12-2026): publish on the development server, the host pulls only what differs. */
declare(strict_types=1);
$base = sys_get_temp_dir() . '/release_' . getmypid();
$mk = function (string $root, array $files) { foreach ($files as $p => $c) { @mkdir(dirname("$root/$p"), 0777, true); file_put_contents("$root/$p", $c); } };
$dev = "$base/dev"; $host = "$base/host";
$mk($dev, ['index.html' => 'root', 'backend/lib/a.php' => '<?php // a1', 'backend/api/b.php' => '<?php // b1', 'backend/config/db.php' => 'SECRET', 'backend/config/hvir.php' => 'SECRET',
    'backend/config/queries.php' => '<?php // q', 'backend/config/hvir.sample.php' => '<?php // sample', 'backend/data/users.json' => '{"secret":1}', 'backend/data/x.log' => 'log',
    'frontend/dist/index.html' => 'i1', 'frontend/dist/version.json' => '{"build":"B1"}', 'frontend/dist/chunks/c1.js' => 'c1', '_to_delete/old.zip' => 'z', 'frontend/src/App.jsx' => 'src', 'deploy/x.ps1' => 'ps']);
$mk($host, ['backend/lib/a.php' => '<?php // a0', 'backend/config/db.php' => 'HOST SECRET', 'backend/data/users.json' => '{"host":1}', 'frontend/dist/index.html' => 'i0', 'frontend/dist/chunks/c1.js' => 'c1']);
$GLOBALS['EMS_REL_ROOT'] = $dev; $GLOBALS['EMS_STORE_DIR'] = "$dev/backend/data";
require_once __DIR__ . '/../admin/release_pull.php';
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }

ok('paths: secrets, data, _to_delete, src, .. refused; code allowed', array_map('rel_path_ok', ['backend/config/db.php', 'backend/config/hvir.php', 'backend/config/appdb.php', 'backend/config/release.php', 'backend/data/users.json', '_to_delete/a.zip', 'frontend/src/App.jsx', 'backend/../x.php', 'backend/lib/a.php', 'backend/config/queries.php', 'backend/config/hvir.sample.php', 'frontend/dist/chunks/c1.js', 'index.html', 'backend/x.log', 'C:/x']),
   [false, false, false, false, false, false, false, false, true, true, true, true, true, false, false]);
$v1 = rel_publish('admin', 'first');
$cur = rel_json_read(rel_dir() . '/current.json');
ok('publish: only code files, no secret / data', array_keys($cur['files']), ['backend/api/b.php', 'backend/config/hvir.sample.php', 'backend/config/queries.php', 'backend/lib/a.php', 'deploy/x.ps1', 'frontend/dist/chunks/c1.js', 'frontend/dist/index.html', 'frontend/dist/version.json', 'index.html']);
ok('publish: version, build, blobs kept', [preg_match('/^v\d{8}-\d{6}$/', $v1['version']), $v1['build'], is_file(rel_blob($cur['files']['backend/lib/a.php'][1]))], [1, 'B1', true]);
file_put_contents("$dev/backend/lib/a.php", '<?php // a1 edited after publish');   // the developer goes on editing: the host still gets the published content

// the host pulls through a fake HTTP that runs the development server's endpoints
$GLOBALS['RP_HTTP'] = function ($method, $url, $body, $saveTo) use ($dev) {
    $save = [$GLOBALS['EMS_STORE_DIR'], $GLOBALS['EMS_REL_ROOT']];
    $GLOBALS['EMS_STORE_DIR'] = "$dev/backend/data"; $GLOBALS['EMS_REL_ROOT'] = $dev;
    parse_str((string)parse_url($url, PHP_URL_QUERY), $q);
    $cur = rel_json_read(rel_dir() . '/current.json');
    $r = [404, ''];
    if (($q['what'] ?? '') === 'manifest') $r = [200, json_encode(['version' => $cur['version'], 'build' => $cur['build'], 'files' => $cur['files']])];
    if (($q['what'] ?? '') === 'blob' && in_array($q['sha'], array_column($cur['files'], 1), true)) { copy(rel_blob($q['sha']), $saveTo); $r = [200, '']; }
    if (($q['what'] ?? '') === 'report') { rel_report_keep(json_decode($body, true)); $r = [200, '{"ok":true}']; }
    [$GLOBALS['EMS_STORE_DIR'], $GLOBALS['EMS_REL_ROOT']] = $save;
    return $r;
};
$GLOBALS['EMS_REL_ROOT'] = $host; $GLOBALS['EMS_STORE_DIR'] = "$host/backend/data";
$GLOBALS['EMS_REL_CFG'] = ['source' => 'http://192.168.2.111:8080/ems-dashboard/backend/api/release.php', 'key' => str_repeat('k', 30)];
ok('check only: nothing written', [str_contains(rp_run(true), '8 files would change'), file_get_contents("$host/backend/lib/a.php")], [true, '<?php // a0']);
$msg = rp_run();
ok('pull: 8 files (c1.js already the same)', $msg, "updated to {$v1['version']}: 8 files (6 new)");
ok('pull: the published content, not the later edit', file_get_contents("$host/backend/lib/a.php"), '<?php // a1');
ok('pull: the host\'s own password file and data untouched', [file_get_contents("$host/backend/config/db.php"), file_get_contents("$host/backend/data/users.json"), is_file("$host/backend/config/hvir.php")], ['HOST SECRET', '{"host":1}', false]);
$ap = rel_json_read("$host/backend/data/release/applied.json");
ok('pull: replaced files kept in _to_delete\release_backup', [file_get_contents("$host/{$ap['backup']}/backend/lib/a.php"), file_get_contents("$host/{$ap['backup']}/frontend/dist/index.html"), rel_json_read("$host/{$ap['backup']}/_release.json")['added']],
   ['<?php // a0', 'i0', ['backend/api/b.php', 'backend/config/hvir.sample.php', 'backend/config/queries.php', 'deploy/x.ps1', 'index.html', 'frontend/dist/version.json']]);
ok('second run: up to date', rp_run(), "up to date ({$v1['version']})");
// a new version, then back to the first one
$GLOBALS['EMS_REL_ROOT'] = $dev; $GLOBALS['EMS_STORE_DIR'] = "$dev/backend/data";
sleep(1);
$v2 = rel_publish('admin', 'second');
ok('second publish: changed list', [$v2['changed'], $v2['changedList']], [1, ['backend/lib/a.php']]);
sleep(1);
$v3 = rel_republish($v1['version'], 'admin');
ok('back to v1 is a new version with v1\'s files', [$v3['from'], $v3['changedList'], str_starts_with($v3['notes'], 'Back to ')], [$v1['version'], ['backend/lib/a.php'], true]);
$GLOBALS['EMS_REL_ROOT'] = $host; $GLOBALS['EMS_STORE_DIR'] = "$host/backend/data";
ok('host after v3: a.php back to the v1 content', [rp_run(), file_get_contents("$host/backend/lib/a.php")], ["up to date ({$v3['version']})", '<?php // a1']);
rp_http(rp_cfg(), 'POST', 'what=report', json_encode(['host' => 'HOST162', 'version' => $v1['version'], 'ok' => true, 'msg' => 'up to date', 'tunnel' => 'https://abc-def.trycloudflare.com']));   // as the task does after a run
$GLOBALS['EMS_REL_ROOT'] = $dev; $GLOBALS['EMS_STORE_DIR'] = "$dev/backend/data";
ok('the development server knows what the host runs', array_values(rel_json_read(rel_dir() . '/hosts.json', []))[0]['version'] ?? '', $v1['version']);
ok('and its internet link (12-12-2026)', array_values(rel_json_read(rel_dir() . '/hosts.json', []))[0]['tunnel'] ?? '', 'https://abc-def.trycloudflare.com');
rel_report_keep(['host' => 'BAD', 'tunnel' => 'javascript:alert(1)']);
ok('a link that is not a plain https address is not kept', rel_json_read(rel_dir() . '/hosts.json', [])['BAD']['tunnel'] ?? 'x', '');
$GLOBALS['EMS_REL_ROOT'] = $host; $GLOBALS['EMS_STORE_DIR'] = "$host/backend/data";
// a wrong manifest path is refused
$GLOBALS['RP_HTTP'] = fn($m, $u, $b, $s) => [200, json_encode(['version' => 'v20261210-235959', 'files' => ['backend/config/db.php' => [1, str_repeat('a', 64)]]])];
$e = ''; try { rp_run(); } catch (Throwable $x) { $e = $x->getMessage(); }
ok('a manifest with a password file is refused', $e, 'manifest: refused path backend/config/db.php');
echo $fail ? "\n$fail FAILED\n" : "\nall passed\n";
exit($fail ? 1 : 0);
