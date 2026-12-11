<?php
declare(strict_types=1);
require __DIR__ . '/../lib/adminnotes.php';
$fail = 0; function ok($c, $t) { global $fail; echo ($c ? 'ok   ' : 'FAIL ') . $t . PHP_EOL; if (!$c) $fail++; }
$d = an_seed('2026-12-11 15:40:00');
ok(count($d['items']) === count(an_seed_notes()) && $d['items'][0]['id'] === 'n001', 'seeded with the setup notes');
$all = implode("\n", array_map(fn($x) => $x['title'] . "\n" . $x['body'], $d['items']));
ok(!an_secret_like($all), 'the setup notes hold no password-like text');
ok(an_secret_like('SQL password: Abc12345') && an_secret_like('token=eyJhIjoiMTIzNDU2Nzg5MCIsInQiOiJhYmNkZWZnaGlqa2xtbm9wcXJzdHV2d3h5ei0xMjM0NTY3ODkwIn0') && !an_secret_like('Change the password on Remote Access'), 'a password or token is refused, the word alone is fine');
$n = an_clean_item(['cat' => 'Nope', 'title' => " A\tB ", 'body' => "line 1\r\nline 2\x07", 'pinned' => 1]);
ok($n['cat'] === 'Other' && $n['title'] === 'A B' && $n['body'] === "line 1\nline 2" && $n['pinned'] === true, 'cleaned: category, title on one line, body keeps its lines');
$d = an_save($d, $n, '', 'admin', 'now');
$last = end($d['items']);
ok($last['id'] === 'n' . str_pad((string)count($d['items']), 3, '0', STR_PAD_LEFT) && $d['log'][0]['what'] === 'added', 'a new note is added with the next id');
$d = an_save($d, ['cat' => 'Other', 'title' => 'A B 2', 'body' => 'x', 'pinned' => false], $last['id'], 'admin', 'now');
ok(end($d['items'])['title'] === 'A B 2' && $d['log'][0]['what'] === 'changed', 'a note is changed in place');
$before = count($d['items']);
$d = an_delete($d, 'n001', 'admin', 'now');
ok(count($d['items']) === $before - 1 && $d['log'][0]['what'] === 'deleted', 'a note is deleted');
$d = an_reseed($d, 'now', 'admin');
ok(count($d['items']) === $before && end($d['items'])['title'] === 'Two web servers', 'reseed brings back only the missing setup note');
echo $fail ? "adminnotes_test: $fail FAILED\n" : "adminnotes_test: ALL OK\n"; exit($fail ? 1 : 0);
