<?php
/**
 * 30-11-2026: the Cloudflare tunnel (remote access to Dixon MES from outside the plant), managed from the admin panel.
 *
 * Two kinds:
 *   quick — "cloudflared tunnel --url http://localhost:PORT": no account, a random *.trycloudflare.com address that changes
 *           at every start and that Cloudflare may close at any time (it is their test service);
 *   named — a tunnel made in the plant's own Cloudflare account, run with its token: the same address always.
 *
 * Nothing here takes a command, a path or a port from the browser: the program is the installed cloudflared.exe, the target
 * is this web server, the token is checked letter by letter and handed over in the environment (never on the command line).
 * State and log live in backend/data (not in git, not served).
 */
require_once __DIR__ . '/store.php';

const TUNNEL_LOG = 'tunnel.log';

/** the installed cloudflared program, or null */
function tunnel_exe(): ?string
{
    $c = ['C:\\Program Files (x86)\\cloudflared\\cloudflared.exe', 'C:\\Program Files\\cloudflared\\cloudflared.exe', '/usr/local/bin/cloudflared', '/usr/bin/cloudflared'];
    foreach ($c as $p) if (@is_file($p)) return $p;
    return null;
}

/** a tunnel token as Cloudflare gives it: one long word of letters, digits and - _ = . */
function tunnel_token_ok($t): bool { return is_string($t) && (bool)preg_match('/\A[A-Za-z0-9_\-=.]{40,4000}\z/', $t); }

/** a public host name such as mes.example.com (shown as the address of the named tunnel) */
function tunnel_host_clean($h): string
{
    $h = strtolower(trim((string)$h));
    $h = preg_replace('#^https?://#', '', $h);
    $h = rtrim((string)$h, '/');
    return preg_match('/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\z/', $h) ? $h : '';
}

/** the address of a quick tunnel, read from cloudflared's log: the LAST *.trycloudflare.com it wrote */
function tunnel_url_from_log(string $log): ?string
{
    if (!preg_match_all('#https://[a-z0-9-]+\.trycloudflare\.com#i', $log, $m) || !$m[0]) return null;
    return strtolower((string)end($m[0]));
}

/** this web server as cloudflared reaches it */
function tunnel_target(): string
{
    $p = (int)($_SERVER['SERVER_PORT'] ?? 8080);
    return 'http://localhost:' . ($p >= 1 && $p <= 65535 ? $p : 8080);
}

/** the arguments of cloudflared for a kind of tunnel (the program path is put before them) */
function tunnel_args(string $mode, string $log, string $target): array
{
    $base = ['tunnel', '--no-autoupdate', '--logfile', $log];
    return $mode === 'named' ? array_merge($base, ['run']) : array_merge($base, ['--url', $target]);
}

function tunnel_log_path(): string { return store_dir() . DIRECTORY_SEPARATOR . TUNNEL_LOG; }

/** is a cloudflared process running on this PC? */
function tunnel_running(): bool
{
    if (stripos(PHP_OS_FAMILY, 'Windows') === 0) {
        $o = (string)@shell_exec('tasklist /FI "IMAGENAME eq cloudflared.exe" /NH 2>NUL');
        return stripos($o, 'cloudflared.exe') !== false;
    }
    return trim((string)@shell_exec('pgrep -x cloudflared 2>/dev/null')) !== '';
}

/** what the admin panel shows, from the saved state — never the token itself (pure: the tests call it with made-up values) */
function tunnel_status_of(array $st, array $sec, bool $running, ?string $log, bool $installed, string $target, ?string $liveHost = null): array
{
    $mode = in_array(($st['mode'] ?? ''), ['quick', 'named'], true) ? $st['mode'] : null;
    $ours = $running && $mode !== null && !empty($st['startedAt']);   // false: a cloudflared started outside the panel (its address is not known here)
    $host = tunnel_host_clean($st['hostname'] ?? '');
    $url = null;
    if ($ours && $mode === 'quick' && $log !== null) $url = tunnel_url_from_log($log);
    if ($ours && $mode === 'named' && $host !== '') $url = 'https://' . $host;
    // a quick tunnel says its own address on its local status port — also one that was started outside the panel
    $live = $running && $url === null && $liveHost !== null && $liveHost !== '';
    if ($live) $url = 'https://' . $liveHost;
    return ['installed' => $installed, 'running' => $running, 'mode' => $ours ? $mode : ($live ? 'quick' : null), 'url' => $url, 'ours' => $ours,
        'startedAt' => $ours ? (string)($st['startedAt'] ?? '') : '', 'by' => $ours ? (string)($st['by'] ?? '') : '',
        'hostname' => $host, 'hasToken' => tunnel_token_ok($sec['token'] ?? null), 'target' => $target,
        'stoppedAt' => (string)($st['stoppedAt'] ?? ''),
        'keep' => !empty($st['keep'])];   // 30-11-2026: started from the panel = kept running (the watchdog task restarts it within a minute)
}

function tunnel_status(): array
{
    $st = store_read('tunnel', []);
    $running = tunnel_running();
    $log = null;
    if ($running && ($st['mode'] ?? '') === 'quick') { $l = @file_get_contents(tunnel_log_path(), false, null, 0, 400000); $log = $l === false ? null : $l; }
    $s = tunnel_status_of($st, store_read('tunnel_secret', []), $running, $log, tunnel_exe() !== null, tunnel_target());
    if ($running && $s['url'] === null) $s = tunnel_status_of($st, store_read('tunnel_secret', []), $running, $log, $s['installed'], $s['target'], tunnel_live_host());
    return $s;
}

/** the host name in the answer of cloudflared's local status port (/quicktunnel): {"hostname":"x.trycloudflare.com"} — else null */
function tunnel_host_from_status(string $json): ?string
{
    $j = json_decode($json, true);
    $h = is_array($j) ? strtolower(trim((string)($j['hostname'] ?? ''))) : '';
    return preg_match('/\A[a-z0-9-]{3,80}\.trycloudflare\.com\z/', $h) ? $h : null;
}

/** ask the running quick tunnel for its address (this PC only: 127.0.0.1, cloudflared's status ports 20241–20245) */
function tunnel_live_host(): ?string
{
    $ctx = stream_context_create(['http' => ['timeout' => 0.5, 'ignore_errors' => true]]);
    for ($p = 20241; $p <= 20245; $p++) {
        $r = @file_get_contents("http://127.0.0.1:$p/quicktunnel", false, $ctx, 0, 2000);
        if (is_string($r) && ($h = tunnel_host_from_status($r))) return $h;
    }
    return null;
}

/** start cloudflared in the background (Windows: start /B). Returns an error text or null. */
function tunnel_start(string $mode, string $by): ?string
{
    $exe = tunnel_exe();
    if (!$exe) return 'cloudflared is not installed on this PC.';
    if (tunnel_running()) return 'A tunnel is already running — stop it first.';
    if ($mode === 'named') {
        $tok = store_read('tunnel_secret', [])['token'] ?? null;
        if (!tunnel_token_ok($tok)) return 'No tunnel token saved yet — save the token of the named tunnel first.';
        putenv('TUNNEL_TOKEN=' . $tok);   // cloudflared reads it from the environment: not visible in the process list
    } else { putenv('TUNNEL_TOKEN'); $mode = 'quick'; }
    $log = tunnel_log_path();
    @file_put_contents($log, '');   // a fresh log: the address read from it is the one of THIS start
    $args = implode(' ', array_map('escapeshellarg', tunnel_args($mode, $log, tunnel_target())));
    if (stripos(PHP_OS_FAMILY, 'Windows') === 0) @pclose(@popen('start "" /B ' . escapeshellarg($exe) . ' ' . $args . ' >NUL 2>&1', 'r'));
    else @exec(escapeshellarg($exe) . ' ' . $args . ' >/dev/null 2>&1 &');
    putenv('TUNNEL_TOKEN');
    store_update('tunnel', fn(array $d) => ['mode' => $mode, 'startedAt' => function_exists('ems_now') ? ems_now() : date('Y-m-d H:i:s'), 'by' => $by, 'keep' => true] + $d, []);
    return null;
}

/** stop every cloudflared on this PC */
function tunnel_stop(): void
{
    if (stripos(PHP_OS_FAMILY, 'Windows') === 0) @shell_exec('taskkill /F /IM cloudflared.exe 2>NUL');
    else @shell_exec('pkill -x cloudflared 2>/dev/null');
    store_update('tunnel', function (array $d) { unset($d['startedAt'], $d['by']); $d['keep'] = false; $d['stoppedAt'] = function_exists('ems_now') ? ems_now() : date('Y-m-d H:i:s'); return $d; }, []);
}

/**
 * The watchdog (backend/admin/tunnel_keep.php, run every minute by a Windows scheduled task): a tunnel that was started
 * from the panel and has stopped by itself is started again — the named one when its token is saved, else a quick one.
 * A tunnel stopped with the Stop button stays stopped. Returns what it did.
 */
function tunnel_keep_plan(array $st, array $sec, bool $running): string
{
    if (empty($st['keep'])) return 'off';
    if ($running) return 'running';
    return ($st['mode'] ?? '') === 'named' && tunnel_token_ok($sec['token'] ?? null) ? 'start-named' : 'start-quick';
}
