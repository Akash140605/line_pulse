<?php
/**
 * 30-11-2026 — keeps the remote-access tunnel running. Run every minute by the Windows scheduled task "Dixon MES tunnel keep":
 *   php-win.exe backend\admin\tunnel_keep.php
 * It starts the tunnel again only when it was started from the admin panel (Remote access) and is not running any more;
 * after "Stop tunnel" it does nothing. Command line only.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli' || isset($_SERVER['REQUEST_METHOD'])) { http_response_code(404); exit; }
require_once dirname(__DIR__) . '/lib/clock.php';
require_once dirname(__DIR__) . '/lib/tunnel.php';
try {
    $st = store_read('tunnel', []);
    $plan = tunnel_keep_plan($st, store_read('tunnel_secret', []), tunnel_running());
    if ($plan === 'start-named' || $plan === 'start-quick') {
        $err = tunnel_start($plan === 'start-named' ? 'named' : 'quick', 'auto-restart');
        @file_put_contents(store_dir() . DIRECTORY_SEPARATOR . 'tunnel_keep.log', date('Y-m-d H:i:s') . ' ' . $plan . ($err ? ' — ' . $err : '') . PHP_EOL, FILE_APPEND);
    }
    echo $plan, PHP_EOL;
} catch (Throwable $e) { echo 'error: ', $e->getMessage(), PHP_EOL; exit(1); }
