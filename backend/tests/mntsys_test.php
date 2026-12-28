<?php
// php tests/mntsys_test.php — PM check sheet, delay reason, maintenance rights and alerts (28-12-2026)
declare(strict_types=1);
require __DIR__ . '/../lib/kpi.php';
$fail = 0; $ok = function (string $t, bool $c, $x = null) use (&$fail) { echo ($c ? 'ok   ' : 'FAIL ') . $t . ($c ? '' : ' → ' . json_encode($x)) . "\n"; if (!$c) $fail++; };
$err = function (callable $f): string { try { $f(); return ''; } catch (InvalidArgumentException $e) { return $e->getMessage(); } };
$pm = ['date' => '2026-12-28', 'line' => 2, 'machine' => 'M1', 'task' => 'Cleaning', 'status' => 'Done'];
$ok('done on its day needs no reason', $err(fn() => kpi_clean_rec('pm', $pm + ['due' => '2026-12-28'])) === '' && $err(fn() => kpi_clean_rec('pm', $pm)) === '');
$ok('done early needs no reason', $err(fn() => kpi_clean_rec('pm', $pm + ['due' => '2026-12-30'])) === '');
$ok('done late needs the reason', strpos($err(fn() => kpi_clean_rec('pm', $pm + ['due' => '2026-12-25'])), 'reason of the delay') !== false);
$r = kpi_clean_rec('pm', $pm + ['due' => '2026-12-25', 'delay' => 'Spare not available', 'checks' => str_repeat('Point number: OK; ', 60)]);
$ok('the whole check sheet is kept', $r['delay'] === 'Spare not available' && strlen($r['checks']) > 1000, strlen($r['checks']));
$s = kpi_setup_clean(['masters' => ['pmchecks' => [['task' => 'Cleaning', 'scope' => 'Conveyor', 'point' => 'Belt clean'], ['task' => 'x']]]]);
$ok('check points kept, a row without its point left out', count($s['masters']['pmchecks']) === 1, $s);
$src = (string)file_get_contents(__DIR__ . '/../lib/auth.php'); preg_match('/const AUTH_RIGHTS.*?\n}\n/s', $src, $m); eval($m[0]);
$ok('day by day: admin always, a login only when given', auth_user_rights(['role' => 'admin']) === ['peday', 'mpstation'] && auth_user_rights(['role' => 'management']) === [] && auth_user_rights(['role' => 'management', 'rights' => ['peday', 'x']]) === ['peday'] && auth_user_rights(['role' => 'tv', 'rights' => ['peday']]) === []);
echo $fail ? "FAILED $fail\n" : "all ok\n"; exit($fail ? 1 : 0);
