<?php
declare(strict_types=1);
require __DIR__ . '/../lib/appleads.php';
$fails = 0; function ok($n, $c) { global $fails; echo ($c ? 'ok   ' : 'FAIL ') . $n . "\n"; if (!$c) $fails++; }
$g = al_clean(['name' => ' Ravi  Kumar ', 'email' => 'Ravi@Dixon.com', 'mobile' => '+91 98765-43210', 'how' => 'prompt']);
ok('a good form is cleaned', is_array($g) && $g['name'] === 'Ravi Kumar' && $g['email'] === 'ravi@dixon.com' && $g['mobile'] === '9876543210' && $g['how'] === 'prompt');
ok('0 in front of the number', is_array(al_clean(['name' => 'Ab', 'email' => 'a@b.in', 'mobile' => '09876543210'])));
ok('no name', is_string(al_clean(['name' => ' ', 'email' => 'a@b.in', 'mobile' => '9876543210'])));
ok('digits only as the name', is_string(al_clean(['name' => '12345', 'email' => 'a@b.in', 'mobile' => '9876543210'])));
ok('a wrong e-mail', is_string(al_clean(['name' => 'Ravi', 'email' => 'ravi@', 'mobile' => '9876543210'])));
ok('a short number', is_string(al_clean(['name' => 'Ravi', 'email' => 'a@b.in', 'mobile' => '98765'])));
ok('a number starting with 5', is_string(al_clean(['name' => 'Ravi', 'email' => 'a@b.in', 'mobile' => '5876543210'])));
ok('html is taken out of the name', al_clean(['name' => '<b>Ravi</b>', 'email' => 'a@b.in', 'mobile' => '9876543210'])['name'] === 'Ravi');
$d = al_add([], $g, '10.0.0.5', 1000, '2026-12-12 14:00:00', 'h');
$d = al_add($d, $g, '10.0.0.5', 1100, '2026-12-12 14:01:40', 'h');
ok('the same mobile twice is one row with n = 2', count($d['items']) === 1 && $d['items'][0]['n'] === 2 && $d['items'][0]['at'] === '2026-12-12 14:00:00' && $d['items'][0]['last'] === '2026-12-12 14:01:40');
$g2 = $g; $g2['mobile'] = '9000000001';
$d = al_add($d, $g2, '10.0.0.6', 1200, 'x', 'h');
ok('another mobile is a new row', count($d['items']) === 2 && $d['items'][1]['id'] !== $d['items'][0]['id']);
$t = []; for ($i = 0; $i < AL_PER_IP_HOUR; $i++) { $x = $g; $x['mobile'] = '90000000' . sprintf('%02d', $i); $t = al_add($t, $x, '1.2.3.4', 5000 + $i, 'x', 'h'); }
ok('throttle after ' . AL_PER_IP_HOUR . ' forms in an hour', al_throttled($t, '1.2.3.4', 5100) && !al_throttled($t, '1.2.3.9', 5100) && !al_throttled($t, '1.2.3.4', 5000 + 3700));
$id = $d['items'][0]['id'];
ok('delete one row', count(al_delete($d, $id)['items']) === 1 && al_delete($d, $id)['items'][0]['mobile'] === '9000000001');
echo $fails ? "FAILED $fails\n" : "ALL OK\n"; exit($fails ? 1 : 0);
