<?php
// php tests/dept_test.php — the Department Master (31-12-2026)
declare(strict_types=1);
require __DIR__ . '/../lib/dept.php';
$fail = 0; $ok = function (string $t, bool $c, $x = null) use (&$fail) { echo ($c ? 'ok   ' : 'FAIL ') . $t . ($c ? '' : ' → ' . json_encode($x)) . "\n"; if (!$c) $fail++; };
$err = function (callable $f): string { try { $f(); return ''; } catch (InvalidArgumentException $e) { return $e->getMessage(); } };
$ok('one name a department', dp_name('Maintenance') === 'Maint' && dp_name('store moulding') === 'Moulding Store' && dp_name(' it ') === 'IT' && dp_name('Paint Shop') === 'Paint Shop');
$ok('a login changes only its own department', dp_may(['role' => 'admin'], 'IT') && dp_may(['role' => 'management', 'dept' => 'Production'], 'Prod') && !dp_may(['role' => 'management', 'dept' => 'Prod'], 'IT') && !dp_may(['role' => 'management', 'dept' => ''], 'IT') && !dp_may(['role' => 'tv', 'dept' => 'IT'], 'IT') && !dp_may(null, 'IT'));
$o = dp_clean(['head' => ' A <b>B</b> ', 'phone' => '98 76abc', 'target' => '30', 'team' => [['name' => 'X', 'role' => 'Eng'], ['name' => '']]], ['note' => 'keep']);
$ok('cleaned, the rest kept', $o['head'] === 'A B' && $o['phone'] === '98 76' && $o['target'] === 30.0 && count($o['team']) === 1 && $o['note'] === 'keep', $o);
$ok('a wrong target or e-mail is refused', $err(fn() => dp_clean(['target' => 2000])) !== '' && $err(fn() => dp_clean(['email' => 'x'])) !== '' && dp_clean(['target' => ''])['target'] === null);
$ok('next day', dp_next('2026-12-31', 'day', '2026-12-31') === '2027-01-01' && dp_next('2026-12-01', 'week', '2026-12-31') === '2027-01-05' && dp_next('2026-12-31', 'week', '2026-12-29') === '2026-12-31' && dp_next('2027-01-31', 'month', '2027-01-31') === '2027-02-28' && dp_next('2026-12-31', 'once', '2026-12-31') === '');
$t = dp_task(['title' => 'Check stock', 'every' => 'week', 'due' => '2026-13-40'], ['by' => 'x'], 't1', '2026-12-31');
$ok('a task', $t['due'] === '2026-12-31' && $t['by'] === 'x' && $err(fn() => dp_task(['title' => ''], [], 't', '2026-12-31')) !== '' && $err(fn() => dp_task(['title' => 'a', 'every' => 'year'], [], 't', '2026-12-31')) !== '', $t);
echo $fail ? "FAILED $fail\n" : "all ok\n"; exit($fail ? 1 : 0);
