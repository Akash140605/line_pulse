<?php
/** Unit test (29-11-2026): a backup / snapshot answer of a finished day that stops inside that day is short-lived. No database. */
$GLOBALS['EMS_NO_DB'] = true;
$GLOBALS['EMS_BACKUP_INFO_DIR'] = sys_get_temp_dir() . '/ems_bi_none_' . getmypid();
$GLOBALS['EMS_BACKUP_USED'] = [];
if (!defined('EMS_PAST_TTL')) define('EMS_PAST_TTL', 7 * 86400);
require_once __DIR__ . '/../lib/cache.php';
$fail = 0;
function ok($n, $c, $e = '') { global $fail; if (!$c) { $fail++; echo "FAIL $n " . json_encode($e) . "\n"; } else echo "ok   $n\n"; }
$_SERVER['SCRIPT_NAME'] = '/api/unit_cachep_' . getmypid() . '.php';
$_GET = ['line' => '1', 'start' => '2020-01-05', 'end' => '2020-01-05'];
$put = function (array $h, int $age) { @file_put_contents(cache_backup_file(), json_encode(['h' => json_encode($h), 'b' => '{"x":1}'])); touch(cache_backup_file(), time() - $age); clearstatcache(); };
$long = cache_ttl(60);
ok('finished day: long ttl', $long > 3600, $long);
$put(['2' => ['upTo' => '2020-01-05 18:07:20', 'syncedAt' => '2020-01-05 18:07:20', 'kind' => 'snapshot']], 3600);
ok('snapshot from inside the day, 1 h old: not served', cache_backup_hit($long) === null);
$put(['2' => ['upTo' => '2020-01-05 18:07:20', 'syncedAt' => '2020-01-05 18:07:20', 'kind' => 'snapshot']], 10);
ok('same, 10 s old: served', is_array(cache_backup_hit($long)));
$put(['2' => ['upTo' => '2020-01-06 07:00:00', 'syncedAt' => '2020-01-06 07:00:00']], 3600);
ok('backup that holds the whole day, 1 h old: served', is_array(cache_backup_hit($long)));
$put(['1' => ['upTo' => '2020-01-06 07:00:00'], '2' => ['upTo' => '2020-01-04 20:00:00']], 3600);
ok('one line stops before the day: not served', cache_backup_hit($long) === null);
@unlink(cache_backup_file());
echo $fail ? "$fail FAILED\n" : "all ok\n";
exit($fail ? 1 : 0);
