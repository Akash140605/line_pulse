<?php
/**
 * 30-11-2026 — keeps the remote-access tunnel running. Run every minute by the Windows scheduled task "Dixon MES tunnel keep":
 *   php-win.exe backend\admin\tunnel_keep.php
 * It starts the tunnel again only when it was started from the admin panel (Remote access) and is not running any more;
 * after "Stop tunnel" it does nothing. Command line only. 02-12-2026: checks the tunnel without opening a command window.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli' || isset($_SERVER['REQUEST_METHOD'])) { http_response_code(404); exit; }
require_once dirname(__DIR__) . '/lib/clock.php';
require_once dirname(__DIR__) . '/lib/tunnel.php';
try {
    // 11-12-2026: "--quick" (setup of a second web server): this PC's tunnel is switched on as a quick tunnel, then started below
    if (in_array('--quick', $argv ?? [], true)) tunnel_run_update(fn(array $d) => ['keep' => true, 'mode' => 'quick'] + $d);
    $st = tunnel_state();   // 11-12-2026: this PC's own tunnel (each web server keeps its own)
    // 02-12-2026: first a look at the tunnel's local status port (no window); tasklist (a command window) only when nothing answers.
    // A quick tunnel is alive only when a status port gives its trycloudflare address — the plant's own "Cloudflared" Windows
    // service answers on the same ports with no address, and was taken for the quick tunnel (so a stopped one was never restarted)
    $alive = empty($st['keep']) ? false : (($st['mode'] ?? '') === 'quick' ? (tunnel_live_host() !== null || tunnel_running()) : tunnel_running());
    // 05-12-2026: a quick tunnel whose process runs but lost Cloudflare (its link dead, /ready 503) for 5 minutes (12-12-2026, was 3): start a new one — not while DNS is down
    if ($alive && !empty($st['keep']) && ($st['mode'] ?? '') === 'quick' && tunnel_running()) {
        $downF = store_dir() . DIRECTORY_SEPARATOR . 'tunnel_down_since.txt';
        $conn = tunnel_quick_connected();
        [$act, $since] = tunnel_stuck_plan($conn, is_file($downF) ? ((int)@file_get_contents($downF) ?: null) : null, time(), 300, $conn || tunnel_dns_ok());   // 12-12-2026: 5 min, and not during a DNS outage
        if ($since === null) { if (is_file($downF)) @unlink($downF); } else @file_put_contents($downF, (string)$since);
        if ($act === 'restart') {
            $pid = (int)($st['pid'] ?? 0);
            if ($pid > 0 && tunnel_pid_alive($pid)) {
                if (stripos(PHP_OS_FAMILY, 'Windows') === 0) @shell_exec('taskkill /F /PID ' . $pid . ' 2>NUL'); else @shell_exec('kill ' . $pid . ' 2>/dev/null');
            }
            @unlink($downF);
            @file_put_contents(store_dir() . DIRECTORY_SEPARATOR . 'tunnel_keep.log', date('Y-m-d H:i:s') . ' quick tunnel not connected for 5 min — restarted' . PHP_EOL, FILE_APPEND);
            $alive = false;
        }
    }
    $plan = tunnel_keep_plan($st, store_read('tunnel_secret', []), $alive);
    if ($plan === 'start-named' || $plan === 'start-quick') {
        $err = tunnel_start($plan === 'start-named' ? 'named' : 'quick', 'auto-restart');
        @file_put_contents(store_dir() . DIRECTORY_SEPARATOR . 'tunnel_keep.log', date('Y-m-d H:i:s') . ' ' . $plan . ($err ? ' — ' . $err : '') . PHP_EOL, FILE_APPEND);
    }
    echo $plan, PHP_EOL;
} catch (Throwable $e) { echo 'error: ', $e->getMessage(), PHP_EOL; exit(1); }
