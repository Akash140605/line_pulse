<?php
/**
 * hvir_capture_run.php (11-12-2026) — every test of the HVIR tester into our settings database (lib/hvircap.php).
 * Run by the scheduled task "Dixon MES HVIR capture" every minute on ONE server (192.168.2.162): each run looks at the
 * tester's table every 10 s for 55 s, so a test is kept even when the tester writes the next one over it a minute later.
 * The tester's database is only read. Status: backend/data/hvir_capture_status.json (shown on the HVIR page).
 *   php hvir_capture_run.php          the 55 s loop
 *   php hvir_capture_run.php --once   one look (setup check)
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
@set_time_limit(300);
require_once __DIR__ . '/../lib/hvircap.php';
require_once __DIR__ . '/../lib/appdb.php';
$once = in_array('--once', $argv ?? [], true);
$lock = fopen(store_dir() . '/hvir_capture.lock', 'c');
if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) { echo "another capture run is busy\n"; exit(0); }
$statusF = store_dir() . '/hvir_capture_status.json';
// 11-12-2026: the first run after this version copies the WHOLE tester table once (its history), then every 10 s as before
$fullF = store_dir() . '/hvir_capture_full.done';
// 12-12-2026: the claim in the shared store too, so the other server / the HVIR page never copies the history at the same time
if (in_array('--full', $argv ?? [], true) || (!is_file($fullF) && hvcap_full_pending() && hvcap_full_claim())) {
    @set_time_limit(0); @ini_set('memory_limit', '1536M');   // 12-12-2026: the tester's long history, streamed
    try {
        $app = appdb(); $src = hvcap_source();
        if ($app && $src) { $r = hvcap_run($app, $src, true); @file_put_contents($fullF, date('Y-m-d H:i:s') . ' ' . json_encode($r)); hvcap_full_mark($r); echo 'full copy: ', json_encode($r), "\n"; }
    } catch (Throwable $e) { $m = preg_replace('/(PWD|Password)=[^;]*/i', '$1=***', $e->getMessage()); hvcap_full_mark(null, $m); echo 'full copy failed: ', $m, "\n"; }
    @set_time_limit(300);
}
$end = time() + ($once ? 0 : 55);
$tot = ['new' => 0, 'updated' => 0, 'runs' => 0];
// 12-12-2026 (plant: "10 second me miss ho sakta hai — sync karo"): a fast look every 2 s (the rows the tester is writing
// now, by TRId), the full look every 30 s (and first)
$lastFull = 0; $srcKeep = null;
do {
    $t = microtime(true);
    try {
        $app = appdb();
        if (!$app) throw new RuntimeException('settings database not reachable');
        $src = $srcKeep ?? hvcap_source();   // 12-12-2026: one connection to the tester for the whole minute (a look every 2 s)
        if (!$src) throw new RuntimeException('HVIR database not set up (config/hvir.php)');
        $srcKeep = $src;
        $isFull = $once || microtime(true) - $lastFull >= 30;
        $r = hvcap_run($app, $src, false, !$isFull);
        if ($isFull) $lastFull = microtime(true);
        $tot['new'] += $r['new']; $tot['updated'] += $r['updated']; $tot['runs']++;
        $st = @json_decode((string)@file_get_contents($statusF), true) ?: [];
        $st = ['ok' => true, 'at' => date('Y-m-d H:i:s'), 'host' => gethostname(), 'seen' => $r['seen'], 'ms' => $r['ms'],
            'lastNew' => $r['new'] ? date('Y-m-d H:i:s') : ($st['lastNew'] ?? ''), 'today' => (($st['day'] ?? '') === date('Y-m-d') ? (int)($st['today'] ?? 0) : 0) + $r['new'], 'day' => date('Y-m-d')];
        @file_put_contents($statusF, json_encode($st), LOCK_EX);
        // 12-12-2026: the task's state also in the shared store (readable from both servers), once a minute
        static $shared = 0;
        if (time() - $shared >= 60) { $shared = time(); try { store_update('hvir_capture_task', fn(array $d) => $st + ['new' => $r['new'], 'updated' => $r['updated']]); } catch (Throwable $e) {} }
        if ($once) echo json_encode($r), "\n";
    } catch (Throwable $e) {
        $srcKeep = null;   // connect again next time
        $msg = preg_replace('/(PWD|Password)=[^;]*/i', '$1=***', $e->getMessage());
        @file_put_contents($statusF, json_encode(['ok' => false, 'at' => date('Y-m-d H:i:s'), 'host' => gethostname(), 'error' => mb_substr($msg, 0, 300)]), LOCK_EX);
        try { store_update('hvir_capture_task', fn(array $d) => ['ok' => false, 'at' => date('Y-m-d H:i:s'), 'host' => gethostname(), 'error' => mb_substr($msg, 0, 300)]); } catch (Throwable $e2) {}
        if ($once) { echo "error: $msg\n"; exit(1); }
    }
    if (time() >= $end) break;
    $wait = 2 - (microtime(true) - $t);
    if ($wait > 0) usleep((int)($wait * 1e6));
} while (time() < $end);
