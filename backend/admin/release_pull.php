<?php
/**
 * release_pull.php (10-12-2026) — the host's update task (192.168.2.162): every 2 minutes (scheduled task "Dixon MES
 * update", deploy/lan2/setup_release_162.ps1) it asks the development server (.111) for the current version and, when it
 * is new, downloads only the files that differ, checks each one's sha256, keeps the files it replaces in
 * _to_delete\release_backup\<version>_<time>\ and puts the new files in place (backend first, index.html and version.json
 * last). Then it tells .111 what this server runs (Versions page).
 *
 *   C:\xampp\php\php.exe backend\admin\release_pull.php          one run (what the task does)
 *   C:\xampp\php\php.exe backend\admin\release_pull.php --check  only says what would change
 *
 * config/release.php (this server only, never published): ['source' => 'http://192.168.2.111:8080/ems-dashboard/backend/api/release.php', 'key' => '…']
 * Never writes a password file, the data folder or a database: such paths are refused even when a manifest lists them.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require_once __DIR__ . '/../lib/release.php';

function rp_log(string $t): void
{
    $f = rel_dir() . '/pull.log';
    if (!is_dir(dirname($f))) @mkdir(dirname($f), 0775, true);
    if (is_file($f) && filesize($f) > 512 * 1024) @rename($f, $f . '.old');
    @file_put_contents($f, date('Y-m-d H:i:s') . ' ' . $t . "\n", FILE_APPEND | LOCK_EX);
    if (!empty($GLOBALS['RP_ECHO'])) echo $t, PHP_EOL;
}

/** HTTP to the development server → [status, body] */
function rp_http(array $cfg, string $method, string $query, ?string $body = null, ?string $saveTo = null): array
{
    $url = $cfg['source'] . (str_contains($cfg['source'], '?') ? '&' : '?') . $query;
    if (!empty($GLOBALS['RP_HTTP'])) return ($GLOBALS['RP_HTTP'])($method, $url, $body, $saveTo);   // tests
    $ch = curl_init($url);
    $fh = $saveTo ? fopen($saveTo, 'wb') : null;
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => 300,
        CURLOPT_HTTPHEADER => ['X-Release-Key: ' . $cfg['key'], 'Content-Type: application/json'], CURLOPT_FOLLOWLOCATION => false]);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    if ($fh) curl_setopt($ch, CURLOPT_FILE, $fh); else curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    $out = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($fh) fclose($fh);
    if ($out === false) throw new RuntimeException("cannot reach the development server: $err");
    return [$code, $fh ? '' : (string)$out];
}

function rp_cfg(): array
{
    $x = $GLOBALS['EMS_REL_CFG'] ?? (@include __DIR__ . '/../config/release.php');
    if (!is_array($x) || !preg_match('#^https?://[A-Za-z0-9.\-]+(:\d+)?/#', (string)($x['source'] ?? '')) || strlen((string)($x['key'] ?? '')) < 20)
        throw new RuntimeException('config/release.php is missing or wrong (source / key)');
    return ['source' => (string)$x['source'], 'key' => (string)$x['key']];
}

/** one update run → summary text */
function rp_run(bool $checkOnly = false): string
{
    $cfg = rp_cfg();
    $dir = rel_dir(); $root = rtrim(str_replace('\\', '/', rel_root()), '/');
    $applied = rel_json_read("$dir/applied.json", []);
    [$code, $raw] = rp_http($cfg, 'GET', 'what=manifest');
    if ($code !== 200) throw new RuntimeException("manifest: HTTP $code " . mb_substr($raw, 0, 120));
    $man = json_decode($raw, true);
    if (!is_array($man) || !preg_match('/^v\d{8}-\d{6}$/', (string)($man['version'] ?? '')) || !is_array($man['files'] ?? null)) throw new RuntimeException('manifest: not readable');
    $v = $man['version'];
    // what differs here (local hashes cached by size + time)
    $want = [];
    foreach ($man['files'] as $p => $f) {
        if (!rel_path_ok((string)$p) || !is_array($f) || !preg_match('/^[a-f0-9]{64}$/', (string)($f[1] ?? ''))) throw new RuntimeException("manifest: refused path $p");
        $want[$p] = [(int)$f[0], (string)$f[1]];
    }
    $local = [];
    foreach (array_keys($want) as $p) if (is_file("$root/$p")) $local[$p] = [(int)filesize("$root/$p"), (int)filemtime("$root/$p")];
    [$have, $cache] = rel_hash($root, $local, rel_json_read("$dir/localcache.json", []));
    rel_json_write("$dir/localcache.json", $cache);
    $todo = [];
    foreach ($want as $p => [$size, $sha]) if (($have[$p][1] ?? '') !== $sha) $todo[$p] = [$size, $sha];
    if (!$todo) {
        if (($applied['version'] ?? '') !== $v) { $applied = ['version' => $v, 'build' => $man['build'] ?? '', 'at' => date('Y-m-d H:i:s'), 'changed' => 0, 'backup' => '']; if (!$checkOnly) rel_json_write("$dir/applied.json", $applied); }
        return "up to date ($v)";
    }
    if ($checkOnly) return count($todo) . " files would change for $v: " . implode(', ', array_slice(array_keys($todo), 0, 20)) . (count($todo) > 20 ? ' …' : '');
    // download into staging (a file downloaded before is kept: the next run goes on)
    $stage = "$dir/staging/$v";
    foreach ($todo as $p => [$size, $sha]) {
        $s = "$stage/$p";
        if (is_file($s) && hash_file('sha256', $s) === $sha) continue;
        if (!is_dir(dirname($s))) @mkdir(dirname($s), 0775, true);
        [$c] = rp_http($cfg, 'GET', 'what=blob&sha=' . $sha, null, "$s.part");
        if ($c !== 200 || hash_file('sha256', "$s.part") !== $sha) { @rename("$s.part", "$s.bad"); throw new RuntimeException("download of $p failed (HTTP $c or wrong sha256)"); }
        if (!@rename("$s.part", $s)) throw new RuntimeException("cannot stage $p");
    }
    // keep what is replaced, then put the new files in place
    $bk = $root . '/_to_delete/release_backup/' . $v . '_' . date('Ymd_His');
    $replaced = []; $added = [];
    foreach (rel_order(array_keys($todo)) as $p) {
        $t = "$root/$p";
        if (is_file($t)) { if (!is_dir(dirname("$bk/$p"))) @mkdir(dirname("$bk/$p"), 0775, true); if (!@copy($t, "$bk/$p")) throw new RuntimeException("cannot keep a copy of $p"); $replaced[] = $p; }
        else $added[] = $p;
        if (!is_dir(dirname($t))) @mkdir(dirname($t), 0775, true);
        $tmp = "$t.new" . getmypid();
        if (!@copy("$stage/$p", $tmp)) throw new RuntimeException("cannot write $p");
        if (!@rename($tmp, $t)) { if (!@copy($tmp, $t)) { @unlink($tmp); throw new RuntimeException("cannot replace $p (in use?)"); } @unlink($tmp); }
    }
    // the hashes of the files just written (the next run must not take them for the old ones)
    $cache = rel_json_read("$dir/localcache.json", []);
    foreach ($todo as $p => [$size, $sha]) $cache[$p] = [(int)filesize("$root/$p"), (int)filemtime("$root/$p"), $sha];
    rel_json_write("$dir/localcache.json", $cache);
    if ($replaced || $added) rel_json_write("$bk/_release.json", ['from' => $applied['version'] ?? '', 'to' => $v, 'replaced' => $replaced, 'added' => $added, 'at' => date('Y-m-d H:i:s')]);
    @rename($stage, "$dir/staging/_done_$v" . '_' . date('His'));
    $applied = ['version' => $v, 'build' => $man['build'] ?? '', 'at' => date('Y-m-d H:i:s'), 'changed' => count($todo), 'backup' => $replaced || $added ? substr($bk, strlen($root) + 1) : ''];
    rel_json_write("$dir/applied.json", $applied);
    $h = rel_json_read("$dir/applied_history.json", []);
    array_unshift($h, $applied);
    rel_json_write("$dir/applied_history.json", array_slice($h, 0, 50));
    return "updated to $v: " . count($todo) . ' files (' . count($added) . ' new)';
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    $GLOBALS['RP_ECHO'] = true;
    $check = in_array('--check', $argv, true);
    if (!is_dir(rel_dir())) @mkdir(rel_dir(), 0775, true);
    $lock = fopen(rel_dir() . '/pull.lock', 'c');
    if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) { echo "another update run is busy\n"; exit(0); }
    $ok = true;
    try { $msg = rp_run($check); } catch (Throwable $e) { $ok = false; $msg = 'FAILED: ' . $e->getMessage(); }
    if (!$check) {
        $prev = rel_json_read(rel_dir() . '/last_report.json', []);
        $prevMsg = (string)($prev['msg'] ?? '');
        // 12-12-2026 (plant: "tunnel do"): this server's internet (tunnel) link goes with the report, so the development
        // server's Versions page shows the link of every server; a new link is reported at once
        $tun = '';
        try { require_once __DIR__ . '/../lib/tunnel.php'; $ts = tunnel_status(); $tun = !empty($ts['running']) ? (string)($ts['url'] ?? '') : ''; } catch (Throwable $e) { $tun = ''; }
        if (!str_starts_with($msg, 'up to date') || $msg !== $prevMsg || $tun !== (string)($prev['tunnel'] ?? '') || time() - (int)@filemtime(rel_dir() . '/last_report.json') > 600) {
            rp_log($msg);
            $a = rel_json_read(rel_dir() . '/applied.json', []);
            $rep = ['host' => php_uname('n'), 'version' => $a['version'] ?? '', 'build' => $a['build'] ?? '', 'at' => date('Y-m-d H:i:s'), 'ok' => $ok, 'msg' => $msg, 'tunnel' => $tun];
            try { rp_http(rp_cfg(), 'POST', 'what=report', json_encode($rep)); } catch (Throwable $e) { /* next run */ }
            rel_json_write(rel_dir() . '/last_report.json', $rep);
        }
    } else echo $msg, PHP_EOL;
    exit($ok ? 0 : 1);
}
