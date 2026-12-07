<?php
/** lib/oleverify.php (07-12-2026): Quality entry verification.  Run: php tests/oleverify_test.php */
declare(strict_types=1);
require __DIR__ . '/../lib/oleverify.php';
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
function bad($n, $fn, $msg) { global $fail; try { $fn(); $fail++; echo "FAIL $n: no error\n"; } catch (InvalidArgumentException $e) { if (strpos($e->getMessage(), $msg) === false) { $fail++; echo "FAIL $n: {$e->getMessage()}\n"; } else echo "ok   $n\n"; } }
$e = ['date' => '2026-12-07', 'line' => 1, 'hour' => 9, 'stops' => [['reason' => 'Tea', 'min' => 10]], 'losses' => [],
      'rework' => [['station' => 'Functional', 'model' => '70DLIM 5', 'reason' => 'Angle not good', 'dept' => 'Supplier', 'qty' => 2]], 'rejects' => [], 'note' => 'x', 'updatedBy' => 'ajay'];
ok('an hour with rework has something to verify', ov_has_quality($e), true);
ok('"No defects" too', ov_has_quality(['noQ' => true]), true);
ok('only loss minutes: nothing to verify', ov_has_quality(['stops' => [['min' => 5]], 'rework' => [], 'rejects' => []]), false);
ok('no entry: nothing to verify', ov_has_quality(null), false);
$sig = ov_sig($e);
ok('fingerprint: same quality part → same', ov_sig($e + ['updatedAt' => 'later']), $sig);
ok('fingerprint: loss minutes / note do not count', ov_sig(['stops' => [], 'note' => 'other'] + $e), $sig);
$e2 = $e; $e2['rework'][0]['qty'] = 3;
ok('fingerprint: qty changed → different', ov_sig($e2) !== $sig, true);
$e3 = $e; $e3['rework'][0]['dept'] = 'Quality';
ok('fingerprint: department changed → different', ov_sig($e3) !== $sig, true);
$v = ['status' => 'ok', 'sig' => $sig, 'by' => 'qa1'];
ok('state: verified ok', ov_state($v, $e), 'ok');
ok('state: wrong', ov_state(['status' => 'wrong'] + $v, $e), 'wrong');
ok('state: edited after verifying → changed', ov_state($v, $e2), 'changed');
ok('state: not verified → pending', ov_state(null, $e), 'pending');
ok('state: nothing to verify → none', ov_state($v, ['rework' => []]), 'none');
ok('clean: ok item', ov_clean_item(['date' => '2026-12-07', 'line' => '2', 'hour' => '10', 'status' => 'ok', 'note' => ' <b>fine</b> ']), ['date' => '2026-12-07', 'line' => 2, 'hour' => 10, 'status' => 'ok', 'note' => 'fine']);
bad('clean: wrong without a note refused', fn() => ov_clean_item(['date' => '2026-12-07', 'line' => 1, 'hour' => 9, 'status' => 'wrong']), 'Write what is wrong');
bad('clean: bad status', fn() => ov_clean_item(['date' => '2026-12-07', 'line' => 1, 'hour' => 9, 'status' => 'yes']), 'status');
bad('clean: bad date', fn() => ov_clean_item(['date' => '07-12-2026', 'line' => 1, 'hour' => 9, 'status' => 'ok']), 'date');
bad('clean: bad hour', fn() => ov_clean_item(['date' => '2026-12-07', 'line' => 1, 'hour' => 24, 'status' => 'ok']), 'hour');
ok('clean: clear', ov_clean_item(['date' => '2026-12-07', 'line' => 1, 'hour' => 9, 'status' => 'clear'])['status'], 'clear');
echo $fail ? "oleverify_test: $fail FAILED\n" : "oleverify_test: ALL OK\n";
exit($fail ? 1 : 0);
