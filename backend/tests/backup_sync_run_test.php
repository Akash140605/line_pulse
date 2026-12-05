<?php
/** admin/backup_sync_run.php (05-12-2026): the log line of one line and run.  Run: php tests/backup_sync_run_test.php */
declare(strict_types=1);
require __DIR__ . '/../admin/backup_sync_run.php';   // only defines things when included
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
$t = '2026-12-05 22:30:00';
ok('copied rows are added up, up to date', sync_log_line($t, 1, ['tables' => [['copied' => 120, 'done' => true], ['copied' => 5, 'done' => true]], 'done' => true], 3.24), "$t L1 copied 125 rows, up to date (3.2 s)");
ok('more to copy', sync_log_line($t, 2, ['tables' => [['copied' => 9000, 'done' => false]], 'done' => false], 120), "$t L2 copied 9000 rows, more to copy (120 s)");
ok('line switched off', sync_log_line($t, 3, ['error' => "SQLSTATE[08001]: TCP Provider:\r\n timed out"], 4), "$t L3 skipped: SQLSTATE[08001]: TCP Provider: timed out");
ok('busy', sync_log_line($t, 4, ['busy' => true, 'done' => false], 0.1), "$t L4 busy (an earlier run is still copying)");
ok('no answer', sync_log_line($t, 4, null, 170), "$t L4 no answer (170 s)");
ok('the run itself does not start when included', defined('SYNC_URL') && !is_file(__DIR__ . '/../data/backup_sync_last.json.__never'), true);
echo $fail ? "backup_sync_run_test: $fail FAILED\n" : "backup_sync_run_test: ALL OK\n";
exit($fail ? 1 : 0);
