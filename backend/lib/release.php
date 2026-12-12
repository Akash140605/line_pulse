<?php
/**
 * release.php (10-12-2026, plant: "development server 111 hai, host 162 pe kiya — admin pe version management bna do")
 * Versions of the software itself, from the development server (.111) to the host (.162):
 *   - PUBLISH (on .111, admin page Versions): a manifest of every file of the software (path → size, sha256) is saved as
 *     the new version (data/release/current.json + history). Only code: backend (no data folder, no password files),
 *     frontend/dist, deploy, sql and the root files. NEVER: config/db.php, hvir.php, appdb.php, release.php, data/, _to_delete.
 *   - PULL (on .162, scheduled task admin/release_pull.php): asks .111 for the manifest (with the release key), downloads
 *     only the files that differ, checks each sha256, keeps the files it replaces in _to_delete\release_backup\<version>,
 *     then puts the new files in place (index.html and version.json last). Reports back what it runs.
 *   - ROLLBACK (on .162, admin page): puts the kept files back.
 * Nothing here touches a database.
 */
declare(strict_types=1);
require_once __DIR__ . '/store.php';

const REL_DIRS = ['backend/', 'frontend/dist/', 'deploy/', 'sql/'];
/** files of backend/config that are code (the others hold passwords and stay on each server) */
const REL_CONFIG_OK = ['queries.php', '.htaccess'];
const REL_BAD_EXT = ['log', 'sqlite', 'sqlite3', 'lock', 'key', 'ini', 'bak', 'tmp', 'pending', 'indb'];

/** the folder of the software (C:\xampp\htdocs\ems-dashboard) */
function rel_root(): string { return $GLOBALS['EMS_REL_ROOT'] ?? dirname(__DIR__, 2); }
function rel_dir(): string { return store_dir() . '/release'; }

/** is this relative path part of a version (and safe to write on the other server) */
function rel_path_ok(string $p): bool
{
    if ($p === '' || strlen($p) > 300 || str_contains($p, '\\') || str_contains($p, "\0") || $p[0] === '/' || preg_match('#(^|/)\.\.?(/|$)#', $p) || preg_match('/^[A-Za-z]:/', $p)) return false;
    if (!preg_match('#^[A-Za-z0-9_./ \-()+@]+$#', $p)) return false;
    foreach (explode('/', $p) as $seg) if ($seg === '' || stripos($seg, '_to_delete') === 0 || in_array(strtolower($seg), ['.git', 'node_modules'], true)) return false;
    $ext = strtolower(pathinfo($p, PATHINFO_EXTENSION));
    if (in_array($ext, REL_BAD_EXT, true)) return false;
    if (!str_contains($p, '/')) return true;                                          // the root files (index.html, web.config, .htaccess …)
    $in = false;
    foreach (REL_DIRS as $d) if (str_starts_with($p, $d)) { $in = true; break; }
    if (!$in) return false;
    if (str_starts_with($p, 'backend/data/')) return false;                           // users, entries, photos: each server's own
    if (str_starts_with($p, 'backend/config/')) {
        $n = substr($p, strlen('backend/config/'));
        return !str_contains($n, '/') && (in_array($n, REL_CONFIG_OK, true) || str_ends_with($n, '.sample.php'));
    }
    return true;
}

/** every file of a version under $root → [path => [size, mtime]] */
function rel_scan(string $root): array
{
    $out = [];
    $root = rtrim(str_replace('\\', '/', $root), '/');
    $walk = function (string $dir) use (&$walk, &$out, $root) {
        foreach (@scandir($dir) ?: [] as $n) {
            if ($n === '.' || $n === '..') continue;
            $f = "$dir/$n"; $rel = substr($f, strlen($root) + 1);
            if (is_dir($f)) {
                if (in_array(strtolower($n), ['.git', 'node_modules'], true) || stripos($n, '_to_delete') === 0 || $rel === 'backend/data') continue;
                $walk($f);
            } elseif (is_file($f) && rel_path_ok($rel)) {
                $out[$rel] = [(int)filesize($f), (int)filemtime($f)];
            }
        }
    };
    $walk($root);
    ksort($out, SORT_STRING);
    return $out;
}

/** sha256 of the files, reusing $cache [path => [size, mtime, sha]] for unchanged files → [path => [size, sha]], new cache */
function rel_hash(string $root, array $files, array $cache): array
{
    $out = []; $newCache = [];
    foreach ($files as $p => [$size, $mtime]) {
        $c = $cache[$p] ?? null;
        // a cached hash only for a file unchanged in size and time, and not written in the last seconds (same-second edits)
        $sha = ($c && $c[0] === $size && $c[1] === $mtime && $mtime < time() - 2) ? $c[2] : hash_file('sha256', "$root/$p");
        $out[$p] = [$size, $sha]; $newCache[$p] = [$size, $mtime, $sha];
    }
    return [$out, $newCache];
}

/** the files that differ between two manifests' file lists → [changed/new paths, removed paths] */
function rel_diff(array $old, array $new): array
{
    $ch = [];
    foreach ($new as $p => $v) if (!isset($old[$p]) || $old[$p][1] !== $v[1]) $ch[] = $p;
    $rm = array_values(array_diff(array_keys($old), array_keys($new)));
    return [$ch, $rm];
}

/** the order to put files in place: backend first, the page's entry files (index.html, version.json) last */
function rel_order(array $paths): array
{
    $rank = function (string $p) {
        if (str_starts_with($p, 'backend/lib/')) return 0;
        if (str_starts_with($p, 'backend/')) return 1;
        if ($p === 'frontend/dist/index.html' || $p === 'frontend/dist/version.json') return 4;
        if (str_starts_with($p, 'frontend/dist/chunks/')) return 2;
        return 3;
    };
    usort($paths, fn($a, $b) => [$rank($a), $a] <=> [$rank($b), $b]);
    return $paths;
}

function rel_json_read(string $f, $def = null) { $j = is_file($f) ? json_decode((string)file_get_contents($f), true) : null; return is_array($j) ? $j : $def; }
function rel_json_write(string $f, array $d): void
{
    if (!is_dir(dirname($f))) @mkdir(dirname($f), 0775, true);
    $tmp = $f . '.tmp' . getmypid();
    file_put_contents($tmp, json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    if (!@rename($tmp, $f)) { @copy($tmp, $f); @unlink($tmp); }
}

/** the release key the host must send (made once on the development server) */
function rel_token(bool $make = false): string
{
    $f = rel_dir() . '/key.txt';
    $t = is_file($f) ? trim((string)file_get_contents($f)) : '';
    if ($t === '' && $make) { if (!is_dir(dirname($f))) @mkdir(dirname($f), 0775, true); $t = bin2hex(random_bytes(24)); file_put_contents($f, $t); }
    return $t;
}

/**
 * PUBLISH: a new version from the files as they are now → the version (without its file list)
 * data/release/current.json = { version, at, by, notes, build, count, size, files: {path: [size, sha]} }
 */
function rel_publish(string $by, string $notes): array
{
    $dir = rel_dir();
    $root = rel_root();
    $cacheF = "$dir/hashcache.json";
    [$files, $cache] = rel_hash($root, rel_scan($root), rel_json_read($cacheF, []));
    rel_json_write($cacheF, $cache);
    $prev = rel_json_read("$dir/current.json");
    [$ch, $rm] = rel_diff($prev['files'] ?? [], $files);
    $build = rel_json_read("$root/frontend/dist/version.json", [])['build'] ?? '';
    $now = function_exists('ems_now') ? substr(str_replace('T', ' ', ems_now()), 0, 19) : date('Y-m-d H:i:s');
    $v = 'v' . preg_replace('/[^0-9]/', '', substr($now, 0, 10)) . '-' . preg_replace('/[^0-9]/', '', substr($now, 11, 8));
    rel_blobs_keep($root, $files);   // the content of every file of this version, kept by its sha256 (the host downloads from here)
    $m = ['version' => $v, 'at' => $now, 'by' => $by, 'notes' => mb_substr(trim($notes), 0, 500), 'build' => $build,
        'count' => count($files), 'size' => array_sum(array_column($files, 0)), 'changed' => count($ch), 'removed' => count($rm),
        'changedList' => array_slice($ch, 0, 300), 'files' => $files];
    rel_json_write("$dir/current.json", $m);
    rel_json_write("$dir/history/$v.json", $m);
    $h = rel_json_read("$dir/history.json", []);
    array_unshift($h, array_diff_key($m, ['files' => 1, 'changedList' => 1]));
    rel_json_write("$dir/history.json", array_slice($h, 0, 100));
    return array_diff_key($m, ['files' => 1]);
}

/** blob store: data/release/blobs/<sha[0..1]>/<sha> — a file's content as published (later edits on .111 do not change it) */
function rel_blob(string $sha): string { return rel_dir() . '/blobs/' . substr($sha, 0, 2) . '/' . $sha; }
function rel_blobs_keep(string $root, array $files): void
{
    foreach ($files as $p => [, $sha]) {
        $b = rel_blob($sha);
        if (is_file($b)) continue;
        if (!is_dir(dirname($b))) @mkdir(dirname($b), 0775, true);
        $tmp = $b . '.tmp' . getmypid();
        if (!@copy("$root/$p", $tmp)) throw new RuntimeException("Cannot keep $p");
        if (hash_file('sha256', $tmp) !== $sha) { @unlink($tmp); throw new RuntimeException("$p changed while publishing — publish again"); }
        if (!@rename($tmp, $b)) { @unlink($tmp); }
    }
}

/** an older version made the current one again (its files are in the blob store) */
function rel_republish(string $old, string $by): array
{
    if (!preg_match('/^v\d{8}-\d{6}$/', $old)) throw new InvalidArgumentException('Unknown version');
    $m = rel_json_read(rel_dir() . "/history/$old.json");
    if (!$m) throw new InvalidArgumentException("Version $old is not kept");
    foreach ($m['files'] as [, $sha]) if (!is_file(rel_blob($sha))) throw new RuntimeException("A file of $old is no longer kept");
    $dir = rel_dir();
    $prev = rel_json_read("$dir/current.json");
    [$ch, $rm] = rel_diff($prev['files'] ?? [], $m['files']);
    $now = function_exists('ems_now') ? substr(str_replace('T', ' ', ems_now()), 0, 19) : date('Y-m-d H:i:s');
    $v = 'v' . preg_replace('/[^0-9]/', '', substr($now, 0, 10)) . '-' . preg_replace('/[^0-9]/', '', substr($now, 11, 8));
    $n = ['version' => $v, 'at' => $now, 'by' => $by, 'notes' => "Back to $old" . ($m['notes'] ? ' (' . mb_substr($m['notes'], 0, 200) . ')' : ''), 'build' => $m['build'] ?? '',
        'count' => count($m['files']), 'size' => array_sum(array_column($m['files'], 0)), 'changed' => count($ch), 'removed' => count($rm), 'changedList' => array_slice($ch, 0, 300), 'files' => $m['files'], 'from' => $old];
    rel_json_write("$dir/current.json", $n);
    rel_json_write("$dir/history/$v.json", $n);
    $h = rel_json_read("$dir/history.json", []);
    array_unshift($h, array_diff_key($n, ['files' => 1, 'changedList' => 1]));
    rel_json_write("$dir/history.json", array_slice($h, 0, 100));
    return array_diff_key($n, ['files' => 1]);
}

/** a report of a host (what it runs) kept on the development server */
function rel_report_keep(array $r): void
{
    $f = rel_dir() . '/hosts.json';
    $h = rel_json_read($f, []);
    $host = preg_replace('/[^A-Za-z0-9_.:\- ]/', '', (string)($r['host'] ?? '?')) ?: '?';
    $h[$host] = ['host' => $host, 'version' => mb_substr((string)($r['version'] ?? ''), 0, 40), 'build' => mb_substr((string)($r['build'] ?? ''), 0, 40),
        'at' => mb_substr((string)($r['at'] ?? ''), 0, 19), 'ok' => !empty($r['ok']), 'msg' => mb_substr((string)($r['msg'] ?? ''), 0, 300),
        'ip' => (string)($_SERVER['REMOTE_ADDR'] ?? ''), 'seen' => date('Y-m-d H:i:s'),
        // 12-12-2026: the host's internet link (its tunnel), only a plain https address
        'tunnel' => preg_match('#\Ahttps://[a-z0-9][a-z0-9.\-]{2,120}\z#i', (string)($r['tunnel'] ?? '')) ? (string)$r['tunnel'] : ''];
    rel_json_write($f, $h);
}
