<?php
/**
 * appdb_move.php (10-12-2026, plant: "192.168.2.162 pe setup — entries, reasons dono server pe same rahein").
 * Copies the software's own settings (EMS_LinePulse_App on THIS PC's SQL Server: model master, line settings, loss
 * reasons, OLE entries, RCA, users, screen setup …) into the shared database named in config/appdb.php (on .162).
 * Production data is not touched: the line databases are never opened here.
 *
 *   C:\xampp\php\php.exe backend\admin\appdb_move.php           shows what would be copied (nothing is written)
 *   C:\xampp\php\php.exe backend\admin\appdb_move.php --go      copies; a store already in the shared database is overwritten
 *                                                               (its earlier version stays in AppStoreHistory)
 * A store saved while SQL Server was down (data/<name>.pending) is taken from its JSON file, which is newer.
 * Never prints a document or a password — only store names, revisions and sizes.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require_once __DIR__ . '/../lib/store.php';

function move_src(): PDO
{
    if (!empty($GLOBALS['EMS_MOVE_SRC_DSN'])) return new PDO($GLOBALS['EMS_MOVE_SRC_DSN'], null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);   // tests
    return new PDO('sqlsrv:Server=' . APPDB_SERVER . ';Database=' . APPDB_NAME . ';TrustServerCertificate=true;LoginTimeout=5', null, null,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::SQLSRV_ATTR_ENCODING => PDO::SQLSRV_ENCODING_UTF8]);
}

/** → [ok, lines of the report] */
function appdb_move(bool $go): array
{
    $out = [];
    $c = appdb_cfg();
    if ($c['user'] === '' && strcasecmp($c['server'], APPDB_SERVER) === 0 && empty($GLOBALS['EMS_MOVE_SRC_DSN'])) return [false, ['config/appdb.php does not name another server: nothing to copy.']];
    $docs = [];
    try {
        $s = move_src();
        $t = appdb_driver($s) === 'sqlite' ? '' : 'dbo.';
        foreach ($s->query("SELECT Name, Rev, Doc FROM {$t}AppStore ORDER BY Name")->fetchAll(PDO::FETCH_NUM) as [$n, $rev, $doc]) { $j = json_decode((string)$doc, true); if (is_array($j)) $docs[$n] = ['doc' => $j, 'from' => "database rev $rev"]; }
    } catch (Throwable $e) {
        // this PC's database cannot be opened by this Windows login: the JSON copies (every save writes one) of the stores it had
        $out[] = 'This PC\'s settings database could not be opened (' . mb_substr(preg_replace('/(pwd|password)=[^;]*/i', '$1=***', $e->getMessage()), 0, 120) . ') — using the JSON copies.';
        foreach (glob(store_dir() . '/*.indb') ?: [] as $m) { $n = basename($m, '.indb'); if (is_file(store_path($n))) $docs[$n] = ['doc' => store_file_read($n, []), 'from' => 'JSON copy']; }
    }
    // a save made while SQL Server was down is newer in its JSON file
    foreach (glob(store_dir() . '/*.pending') ?: [] as $p) {
        $n = basename($p, '.pending');
        if (is_file(store_path($n))) $docs[$n] = ['doc' => store_file_read($n, []), 'from' => 'JSON file (saved while SQL Server was down)'];
    }
    if (!$docs) return [false, ['This PC\'s settings database has no store.']];
    $GLOBALS['EMS_APPDB_SHARED'] = true;
    @unlink(appdb_down_file()); @unlink(appdb_ready_file());
    $a = appdb();
    if (!$a) { $d = @json_decode((string)@file_get_contents(appdb_down_file()), true); return [false, ['The shared database (' . $c['server'] . ' / ' . $c['database'] . ') does not answer: ' . ($d['error'] ?? '')]]; }
    $out[] = ($go ? 'Copying' : 'Would copy') . ' ' . count($docs) . ' stores to ' . $c['server'] . ' / ' . $c['database'] . ':';
    foreach ($docs as $n => $x) {
        $kb = round(strlen((string)json_encode($x['doc'])) / 1024, 1);
        $there = appdb_rev($a, $n);
        $line = sprintf('  %-28s %8s KB  from %s%s', $n, $kb, $x['from'], $there ? " — replaces rev $there there" : ' — new there');
        if ($go) {
            $lock = store_lock($n);
            try {
                appdb_begin($a);
                $old = appdb_get($a, $n, true);
                $rev = appdb_put($a, $n, $x['doc'], $old);
                appdb_commit($a);
                @unlink(store_pending_file($n));
                @file_put_contents(store_synced_file($n), (string)$rev);
                $line .= " → rev $rev";
            } catch (Throwable $e) { appdb_rollback($a); $line .= ' → FAILED: ' . $e->getMessage(); }
            finally { store_unlock($lock); }
        }
        $out[] = $line;
    }
    if (!$go) $out[] = 'Nothing written. Run again with --go to copy.';
    return [true, $out];
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    [$ok, $lines] = appdb_move(in_array('--go', $argv, true));
    echo implode(PHP_EOL, $lines) . PHP_EOL;
    exit($ok ? 0 : 1);
}
