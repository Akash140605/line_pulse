<?php
/**
 * 05-12-2026: the line backup copy, run by Windows Task Scheduler every 5 minutes with php-win.exe (no window on the
 * screen) — the same work as backup_sync.bat: asks mirror_sync.php on this PC to copy the new scans of each line into
 * EMS_Backup_Line<N>. The line servers are only read. A line that is switched off answers with an error and is skipped.
 *
 *   Task:  "Dixon MES backup sync"  →  C:\xampp\php\php-win.exe C:\xampp\htdocs\ems-dashboard\backend\admin\backup_sync_run.php
 *   Log:   backend/data/backup_sync.log (one line per line and run, kept under 512 KB)  ·  last answers: backup_sync_last.json
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
@set_time_limit(0);
date_default_timezone_set('Asia/Kolkata');   // the log is read in plant time

const SYNC_URL = 'http://127.0.0.1:8080/ems-dashboard/backend/admin/mirror_sync.php';
const SYNC_LINES = [1, 2, 3, 4];
const SYNC_BUDGET = 120;   // seconds of copying per line and run (mirror_sync.php stops itself then)

/** One line of the log: time, line, what happened (copied rows / done / the error in short). */
function sync_log_line(string $now, int $line, ?array $j, float $sec): string
{
    if (!is_array($j)) return "$now L$line no answer (" . round($sec, 1) . " s)";
    if (!empty($j['error'])) return "$now L$line skipped: " . mb_substr(preg_replace('/\s+/', ' ', (string)$j['error']), 0, 120);
    if (!empty($j['busy'])) return "$now L$line busy (an earlier run is still copying)";
    $rows = 0;
    foreach ((array)($j['tables'] ?? []) as $t) $rows += (int)($t['copied'] ?? $t['rows'] ?? 0);
    return "$now L$line copied $rows rows" . (array_key_exists('done', $j) ? (!empty($j['done']) ? ', up to date' : ', more to copy') : '') . ' (' . round($sec, 1) . ' s)';
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    $dataDir = __DIR__ . '/../data';
    $log = $dataDir . '/backup_sync.log';
    $last = [];
    foreach (SYNC_LINES as $line) {
        $t0 = microtime(true);
        $ctx = stream_context_create(['http' => ['timeout' => SYNC_BUDGET + 50, 'ignore_errors' => true]]);
        $raw = @file_get_contents(SYNC_URL . '?line=' . $line . '&budget=' . SYNC_BUDGET, false, $ctx);
        $j = is_string($raw) ? json_decode($raw, true) : null;
        $sec = microtime(true) - $t0;
        $last[(string)$line] = is_array($j) ? $j : ['error' => 'no answer'];
        if (is_file($log) && (int)@filesize($log) > 512 * 1024) @rename($log, $log . '.old');
        @file_put_contents($log, sync_log_line(date('Y-m-d H:i:s'), $line, $j, $sec) . "\n", FILE_APPEND | LOCK_EX);
    }
    // 10-12-2026: uploaded files the shared settings database does not have yet (two web servers; nothing when not shared)
    try {
        require_once __DIR__ . '/../lib/filesync.php';
        if (filesync_on()) { [$p, , $bad] = filesync_push_all($dataDir . '/files'); if ($p || $bad) @file_put_contents($log, date('Y-m-d H:i:s') . " files: $p copied to the shared database" . ($bad ? ", $bad failed" : '') . "\n", FILE_APPEND | LOCK_EX); }
    } catch (Throwable $e) { /* next run */ }
    @file_put_contents($dataDir . '/backup_sync_last.json', json_encode(['at' => date('Y-m-d H:i:s'), 'lines' => $last], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX);
}
