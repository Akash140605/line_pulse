<?php
/** Unit test (04-12-2026): an all-lines answer of a finished period with a line that did not answer is not kept for days. No database. */
$GLOBALS['EMS_NO_DB'] = true;
$GLOBALS['EMS_BACKUP_INFO_DIR'] = sys_get_temp_dir() . '/ems_bi_none_' . getmypid();
$GLOBALS['EMS_BACKUP_USED'] = [];
define('EMS_PAST_TTL', 7 * 86400);   // as api/all_lines.php
require_once __DIR__ . '/../lib/cache.php';
$fail = 0;
function ok($n, $c, $e = '') { global $fail; if (!$c) { $fail++; echo "FAIL $n " . json_encode($e) . "\n"; } else echo "ok   $n\n"; }
$_SERVER['SCRIPT_NAME'] = '/api/unit_cache_fl_' . getmypid() . '.php';
$today = ems_today();
$_GET = ['start' => '2026-11-01', 'end' => '2026-11-30', 'lineOnly' => '3'];
$f = cache_file();
$good = '{"lines":[{"line":"3","name":"Line 3","ok":true,"error":null,"daily":[{"d":"2026-11-02","q":1651}]}]}';
$dead = '{"lines":[{"line":"3","name":"Line 3","ok":false,"error":"SQLSTATE[08001] TCP Provider: timeout","daily":[]}]}';
$snap = '{"lines":[{"line":"3","name":"Line 3","ok":true,"error":null,"snapshot":true,"daily":[]}]}';
ok('marker: good row', !cache_has_failed_line($good));
ok('marker: line not answering', cache_has_failed_line($dead));
ok('marker: last good copy', cache_has_failed_line($snap));
foreach (['good' => [$good, true], 'dead' => [$dead, false], 'snapshot' => [$snap, false]] as $k => [$body, $keep]) {
    file_put_contents($f, $body);
    touch($f, time() - 2 * 86400); clearstatcache();   // saved two days ago, after the period ended
    ok("$k answer, 2 days old: " . ($keep ? 'still used (finished period)' : 'asked again'), (cache_hit(60) === $f) === $keep);
    touch($f, time() - 10); clearstatcache();
    ok("$k answer, 10 s old: used (short TTL)", cache_hit(60) === $f);
}
@unlink($f);
echo $fail ? "$fail FAILED\n" : "all ok\n";
exit($fail ? 1 : 0);
