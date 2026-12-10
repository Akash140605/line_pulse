<?php
/** lib/filesync.php (10-12-2026): uploaded files on two web servers through the shared settings database. */
declare(strict_types=1);
$base = sys_get_temp_dir() . '/filesync_' . getmypid();
@mkdir("$base/a/files", 0777, true); @mkdir("$base/b/files", 0777, true);
$GLOBALS['EMS_STORE_DIR'] = "$base/a";
$GLOBALS['EMS_APPDB_DSN'] = "sqlite:$base/app.db";
$GLOBALS['EMS_APPDB_DOWN_FILE'] = "$base/down.json";
$GLOBALS['EMS_APPDB_READY_FILE'] = "$base/ready.txt";
$GLOBALS['EMS_APPDB_CFG'] = "$base/none.php";
require_once __DIR__ . '/../lib/filesync.php';
$fail = 0;
function ok($n, $a, $b) { global $fail; if ($a !== $b) { $fail++; echo "FAIL $n: got " . json_encode($a) . " expected " . json_encode($b) . "\n"; } else echo "ok   $n\n"; }
$jpg = "\xFF\xD8\xFF\xE0" . random_bytes(3000) . "\x00\xFF";
$id1 = str_repeat('a', 24); $id2 = str_repeat('b', 24);
file_put_contents("$base/a/files/$id1.jpg", $jpg);

// not shared: nothing goes to the database, a missing file stays missing
filesync_put("$base/a/files", $id1, 'jpg');
ok('not shared: B cannot get it', filesync_get("$base/b/files", $id1, 'jpg'), false);

$GLOBALS['EMS_APPDB_SHARED'] = true;
filesync_put("$base/a/files", $id1, 'jpg');
ok('shared: B gets A\'s upload byte for byte', [filesync_get("$base/b/files", $id1, 'jpg'), @file_get_contents("$base/b/files/$id1.jpg") === $jpg], [true, true]);
ok('a wrong extension is not served', filesync_get("$base/b/files", $id1, 'png'), false);
// an old file of B (before the database had files) is pushed by the backup task
file_put_contents("$base/b/files/$id2.pdf", '%PDF-1.7 old'); file_put_contents("$base/b/files/notes.txt", 'not an upload');
ok('push all: B\'s old file copied, A\'s already there, other names left', filesync_push_all("$base/b/files"), [1, 1, 0]);
ok('…and A gets it', [filesync_get("$base/a/files", $id2, 'pdf'), file_get_contents("$base/a/files/$id2.pdf")], [true, '%PDF-1.7 old']);
ok('push again: nothing new', filesync_push_all("$base/a/files"), [0, 2, 0]);
echo $fail ? "\n$fail FAILED\n" : "\nall passed\n";
exit($fail ? 1 : 0);
