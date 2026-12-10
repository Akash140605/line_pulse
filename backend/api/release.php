<?php
/**
 * release.php (10-12-2026) — versions of the software: publish on the development server (.111), the host (.162) pulls.
 * See lib/release.php. Nothing here touches a database.
 *
 * For the host's update task (no login; the release key in the header X-Release-Key, plant network only):
 *   GET ?what=manifest              → the current version with its files { version, build, files: {path: [size, sha256]} }
 *   GET ?what=blob&sha=<sha256>     → one file's content (only a file of the current version)
 *   POST { what: 'report', host, version, build, at, ok, msg } → kept for the Versions page
 * Admin (Versions page):
 *   GET ?what=status[&key=1]        → { published, history, hosts, local (this server as a host), key (masked, or full with key=1) }
 *   POST { action: 'publish', notes } | { action: 'repub', version } | { action: 'newkey' }
 */
declare(strict_types=1);
ini_set('display_errors', '0');
@set_time_limit(600);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/release.php';

$what = (string)($_GET['what'] ?? '');
$m = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$hostCall = in_array($what, ['manifest', 'blob', 'report'], true);

if ($hostCall) {
    // the host's update task: the release key, from the plant network
    header('Cache-Control: no-store');
    $key = rel_token();
    $sent = (string)($_SERVER['HTTP_X_RELEASE_KEY'] ?? '');
    if (!store_private_ip(store_client_ip()) || $key === '' || $sent === '' || !hash_equals($key, $sent)) {
        http_response_code(403); header('Content-Type: application/json'); echo json_encode(['error' => 'Wrong release key or not from the plant network']); exit;
    }
    $cur = rel_json_read(rel_dir() . '/current.json');
    if ($what === 'manifest') {
        header('Content-Type: application/json; charset=utf-8');
        if (!$cur) { http_response_code(404); echo json_encode(['error' => 'Nothing published yet']); exit; }
        echo json_encode(['version' => $cur['version'], 'at' => $cur['at'], 'build' => $cur['build'], 'notes' => $cur['notes'], 'files' => $cur['files']], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($what === 'blob') {
        $sha = (string)($_GET['sha'] ?? '');
        $ok = preg_match('/^[a-f0-9]{64}$/', $sha) && $cur && in_array($sha, array_column($cur['files'], 1), true) && is_file(rel_blob($sha));
        if (!$ok) { http_response_code(404); header('Content-Type: application/json'); echo json_encode(['error' => 'Not a file of the current version']); exit; }
        header('Content-Type: application/octet-stream');
        header('Content-Length: ' . filesize(rel_blob($sha)));
        readfile(rel_blob($sha));
        exit;
    }
    if ($m !== 'POST') { http_response_code(405); exit; }
    $b = json_decode((string)file_get_contents('php://input'), true);
    rel_report_keep(is_array($b) ? $b : []);
    header('Content-Type: application/json'); echo json_encode(['ok' => true]); exit;
}

require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('admin');
$who = (string)($me['display'] ?? $me['user'] ?? 'admin');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
try {
    if ($m === 'GET') {
        $dir = rel_dir();
        $cur = rel_json_read("$dir/current.json");
        $key = rel_token();
        $local = rel_json_read("$dir/applied.json");
        $pullCfg = is_file(__DIR__ . '/../config/release.php');
        $log = is_file("$dir/pull.log") ? array_slice(file("$dir/pull.log", FILE_IGNORE_NEW_LINES) ?: [], -15) : [];
        $build = rel_json_read(rel_root() . '/frontend/dist/version.json', [])['build'] ?? '';
        echo json_encode([
            'published' => $cur ? array_diff_key($cur, ['files' => 1]) : null,
            'history' => rel_json_read("$dir/history.json", []),
            'hosts' => array_values(rel_json_read("$dir/hosts.json", [])),
            'key' => $key === '' ? '' : (!empty($_GET['key']) ? $key : substr($key, 0, 4) . str_repeat('•', 12) . substr($key, -4)),
            'local' => ['build' => $build, 'applied' => $local, 'isHost' => $pullCfg, 'log' => $log, 'server' => php_uname('n')],
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
    $body = store_begin();
    $act = (string)($body['action'] ?? '');
    if ($act === 'publish') { rel_token(true); echo json_encode(['ok' => true, 'version' => rel_publish($who, (string)($body['notes'] ?? ''))], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
    if ($act === 'repub') { echo json_encode(['ok' => true, 'version' => rel_republish((string)($body['version'] ?? ''), $who)], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
    if ($act === 'newkey') { @rename(rel_dir() . '/key.txt', rel_dir() . '/key.old.' . date('Ymd_His')); echo json_encode(['ok' => true, 'key' => rel_token(true)]); exit; }
    store_fail(400, 'action must be publish, repub or newkey');
} catch (InvalidArgumentException $e) {
    store_fail(400, $e->getMessage());
} catch (Throwable $e) {
    store_fail(500, 'Versions: ' . $e->getMessage());
}
