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

/**
 * Where the tunnel leads: the REMOTE DOOR of this PC (Apache conf/extra/linepulse-remote.conf, 127.0.0.1:8090) — never the
 * plant's own port. Only through the door Dixon MES is read only for the visitor, only the app and its API open (not
 * phpMyAdmin or anything else of this XAMPP), and a login from the tunnel's address is accepted.
 */
const TUNNEL_DOOR_PORT = 8090;
function tunnel_target(): string { return 'http://localhost:' . TUNNEL_DOOR_PORT; }
/** is the remote door listening? */
function tunnel_door_open(): bool
{
    $c = @fsockopen('127.0.0.1', TUNNEL_DOOR_PORT, $e, $m, 1.0);
    if (!$c) return false;
    fclose($c);
    return true;
}

/** the arguments of cloudflared for a kind of tunnel (the program path is put before them) */
function tunnel_args(string $mode, string $log, string $target): array
{
    $base = ['tunnel', '--no-autoupdate', '--logfile', $log];
    return $mode === 'named' ? array_merge($base, ['run']) : array_merge($base, ['--url', $target]);
}

function tunnel_log_path(): string { return store_dir() . DIRECTORY_SEPARATOR . TUNNEL_LOG; }

/** how many cloudflared processes run on this PC */
function tunnel_count(): int
{
    if (stripos(PHP_OS_FAMILY, 'Windows') === 0) return substr_count(strtolower((string)@shell_exec('tasklist /FI "IMAGENAME eq cloudflared.exe" /NH 2>NUL')), 'cloudflared.exe');
    return count(array_filter(explode("\n", trim((string)@shell_exec('pgrep -x cloudflared 2>/dev/null')))));
}
/** is THE tunnel of the panel running — the process it started (its number is kept in the store) */
function tunnel_pid_alive($pid): bool
{
    $pid = (int)$pid;
    if ($pid <= 0) return false;
    if (stripos(PHP_OS_FAMILY, 'Windows') === 0) return stripos((string)@shell_exec('tasklist /FI "PID eq ' . $pid . '" /NH 2>NUL'), 'cloudflared.exe') !== false;
    return trim((string)@shell_exec('ps -p ' . $pid . ' -o comm= 2>/dev/null')) === 'cloudflared';
}
/**
 * 11-12-2026: two web servers (.111 and .162) share the settings database, so the store "tunnel" holds only what is the
 * same for both (named tunnel address, remoteWrite). What belongs to THIS PC — its cloudflared process, kept running or
 * stopped, quick or named, started when and by whom — is kept in a file of this PC only (backend/data/tunnel_run.json).
 */
const TUNNEL_RUN_KEYS = ['mode', 'pid', 'startedAt', 'by', 'keep', 'stoppedAt'];
function tunnel_run_file(): string { return store_dir() . DIRECTORY_SEPARATOR . 'tunnel_run.json'; }
function tunnel_run_read(): array
{
    $f = tunnel_run_file();
    if (is_file($f)) { $j = json_decode((string)@file_get_contents($f), true); return is_array($j) ? $j : []; }
    // the first look after the update: the shared state is taken over only by the PC whose cloudflared it names
    $sh = store_read('tunnel', []);
    $run = tunnel_pid_alive($sh['pid'] ?? 0) ? array_intersect_key($sh, array_flip(TUNNEL_RUN_KEYS)) : ['keep' => false];
    tunnel_run_write($run);
    return $run;
}
function tunnel_run_write(array $run): void
{
    $f = tunnel_run_file();
    $tmp = $f . '.tmp' . getmypid();
    if (@file_put_contents($tmp, json_encode($run, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)) === false) throw new RuntimeException('cannot write the tunnel state');
    if (!@rename($tmp, $f)) { @copy($tmp, $f); @unlink($tmp); }
}
function tunnel_run_update(callable $fn): array { $r = $fn(tunnel_run_read()); tunnel_run_write($r); return $r; }
/** the whole state of this PC's tunnel: the shared settings + this PC's own process */
function tunnel_state(): array { return tunnel_run_read() + array_diff_key(store_read('tunnel', []), array_flip(TUNNEL_RUN_KEYS)); }

/** the panel's own tunnel is running */
function tunnel_running(): bool { return tunnel_pid_alive(tunnel_run_read()['pid'] ?? 0); }

/**
 * 02-12-2026: is a cloudflared answering on its local status port (127.0.0.1:20241–20245)? An HTTP look — it opens no
 * command window, so the watchdog that runs every minute no longer flashes one on the screen (tasklist did).
 */
function tunnel_port_alive(): bool
{
    $ctx = stream_context_create(['http' => ['timeout' => 0.4, 'ignore_errors' => true]]);
    for ($p = 20241; $p <= 20245; $p++) {
        $r = @file_get_contents("http://127.0.0.1:$p/ready", false, $ctx, 0, 200);
        if ($r !== false) return true;
    }
    return false;
}

/** what the admin panel shows, from the saved state — never the token itself (pure: the tests call it with made-up values) */
function tunnel_status_of(array $st, array $sec, bool $running, ?string $log, bool $installed, string $target, ?string $liveHost = null, int $others = 0): array
{
    $mode = in_array(($st['mode'] ?? ''), ['quick', 'named'], true) ? $st['mode'] : null;
    $ours = $running && $mode !== null && !empty($st['startedAt']);   // the tunnel the panel started
    $host = tunnel_host_clean($st['hostname'] ?? '');
    $url = null;
    if ($ours && $mode === 'quick' && $log !== null) $url = tunnel_url_from_log($log);
    if ($ours && $mode === 'named' && $host !== '') $url = 'https://' . $host;
    // a quick tunnel says its own address on its local status port — also one that was started outside the panel
    $live = !$ours && $others > 0 && $liveHost !== null && $liveHost !== '';
    if ($live) $url = 'https://' . $liveHost;
    return ['installed' => $installed, 'running' => $ours || $others > 0, 'mode' => $ours ? $mode : ($live ? 'quick' : null), 'url' => $url, 'ours' => $ours,
        'others' => $others,   // cloudflared processes on this PC that the panel did not start (e.g. one left running in a command window)
        'startedAt' => $ours ? (string)($st['startedAt'] ?? '') : '', 'by' => $ours ? (string)($st['by'] ?? '') : '',
        'hostname' => $host, 'hasToken' => tunnel_token_ok($sec['token'] ?? null), 'target' => $target,
        'stoppedAt' => (string)($st['stoppedAt'] ?? ''),
        'keep' => !empty($st['keep']),
        'remoteWrite' => !empty($st['remoteWrite'])];   // visitors through the tunnel may also save (else read only)   // 30-11-2026: started from the panel = kept running (the watchdog task restarts it within a minute)
}

function tunnel_status(): array
{
    $st = tunnel_state();
    $sec = store_read('tunnel_secret', []);
    $running = tunnel_pid_alive($st['pid'] ?? 0);
    $others = max(0, tunnel_count() - ($running ? 1 : 0));
    $log = null;
    if ($running && ($st['mode'] ?? '') === 'quick') { $l = @file_get_contents(tunnel_log_path(), false, null, 0, 400000); $log = $l === false ? null : $l; }
    $s = tunnel_status_of($st, $sec, $running, $log, tunnel_exe() !== null, tunnel_target(), !$running && $others > 0 ? tunnel_live_host() : null, $others);
    return $s + ['door' => tunnel_door_open(), 'pc' => (string)gethostname()];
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

/**
 * 05-12-2026: is the quick tunnel connected to Cloudflare? Its status port must give its trycloudflare address AND say
 * ready (HTTP 200). A cloudflared that lost its connections still gives the address but answers /ready with 503 — its
 * public link then no longer works (the name is gone from Cloudflare's DNS), though the process keeps running.
 */
function tunnel_quick_connected(): bool
{
    $ctx = stream_context_create(['http' => ['timeout' => 0.6, 'ignore_errors' => true]]);
    for ($p = 20241; $p <= 20245; $p++) {
        $r = @file_get_contents("http://127.0.0.1:$p/quicktunnel", false, $ctx, 0, 2000);
        if (!is_string($r) || !tunnel_host_from_status($r)) continue;
        $http_response_header = null;
        @file_get_contents("http://127.0.0.1:$p/ready", false, $ctx, 0, 500);
        $code = 0;
        foreach ((array)($http_response_header ?? []) as $h) if (preg_match('#^HTTP/\S+\s+(\d{3})#', (string)$h, $m)) $code = (int)$m[1];
        if ($code === 200) return true;
    }
    return false;
}

/**
 * 05-12-2026: what the watchdog does with a quick tunnel whose process runs: 'ok' (connected), 'wait' (not connected for
 * less than $grace seconds — cloudflared reconnects by itself) or 'restart' (not connected for $grace seconds or more: a new
 * quick tunnel, a new link). Returns [action, the time it was first seen not connected or null].
 */
function tunnel_stuck_plan(bool $connected, ?int $downSince, int $now, int $grace = 300, bool $dnsOk = true, int $maxWait = 1800): array
{
    if ($connected) return ['ok', null];
    $since = $downSince ?: $now;
    // 12-12-2026 (plant: "DNS error se woh band bhi na ho"): while this PC cannot look up Cloudflare's names (a DNS outage) a
    // new quick tunnel would not start either and the old link would be thrown away for nothing — wait: cloudflared connects
    // again by itself, with the SAME link, when DNS is back. Only after $maxWait (30 min) down is a new one started anyway.
    if (!$dnsOk && $now - $since < $maxWait) return ['wait', $since];
    return [$now - $since >= $grace ? 'restart' : 'wait', $since];
}

/** 12-12-2026: can this PC look up Cloudflare's tunnel names now (DNS working)? */
function tunnel_dns_ok(): bool
{
    foreach (['region1.v2.argotunnel.com', 'api.trycloudflare.com'] as $h) {
        $ip = @gethostbyname($h);
        if (is_string($ip) && $ip !== $h && filter_var($ip, FILTER_VALIDATE_IP)) return true;
    }
    return false;
}

/**
 * Start cloudflared in the background — no window, not tied to a command prompt (Windows: Start-Process -WindowStyle Hidden;
 * its process number is kept so that exactly this process is watched and stopped). Returns an error text or null.
 */
function tunnel_start(string $mode, string $by): ?string
{
    $exe = tunnel_exe();
    if (!$exe) return 'cloudflared is not installed on this PC.';
    if (tunnel_running()) return 'The tunnel is already running — stop it first.';
    if (!tunnel_door_open()) return 'The remote door of this PC (port ' . TUNNEL_DOOR_PORT . ') is not open — the tunnel is only allowed to lead there.';
    if ($mode === 'named') {
        $tok = store_read('tunnel_secret', [])['token'] ?? null;
        if (!tunnel_token_ok($tok)) return 'No tunnel token saved yet — save the token of the named tunnel first.';
        putenv('TUNNEL_TOKEN=' . $tok);   // cloudflared reads it from the environment: not visible in the process list
    } else { putenv('TUNNEL_TOKEN'); $mode = 'quick'; }
    $log = tunnel_log_path();
    $real = realpath(dirname($log)); if ($real) $log = $real . DIRECTORY_SEPARATOR . TUNNEL_LOG;
    if (preg_match('/[\'"`$\s]/', $log) || preg_match('/[\'"`$]/', $exe)) { putenv('TUNNEL_TOKEN'); return 'The tunnel cannot be started from this folder (its path has a space or a quote).'; }
    @file_put_contents($log, '');   // a fresh log: the address read from it is the one of THIS start
    $args = tunnel_args($mode, $log, tunnel_target());
    $pid = 0;
    if (stripos(PHP_OS_FAMILY, 'Windows') === 0) {
        $ps = "(Start-Process -FilePath '" . $exe . "' -ArgumentList '" . implode(' ', $args) . "' -WindowStyle Hidden -PassThru).Id";
        $out = []; @exec('powershell -NoProfile -NonInteractive -WindowStyle Hidden -Command "' . $ps . '" 2>NUL', $out);
        $pid = (int)trim((string)end($out));
    } else {
        $pid = (int)trim((string)@shell_exec(escapeshellarg($exe) . ' ' . implode(' ', array_map('escapeshellarg', $args)) . ' >/dev/null 2>&1 & echo $!'));
    }
    putenv('TUNNEL_TOKEN');
    if ($pid <= 0) return 'cloudflared could not be started.';
    tunnel_run_update(fn(array $d) => ['mode' => $mode, 'pid' => $pid, 'startedAt' => function_exists('ems_now') ? ems_now() : date('Y-m-d H:i:s'), 'by' => $by, 'keep' => true] + $d);
    return null;
}

/** stop the panel's own tunnel (exactly its process) */
function tunnel_stop(): void
{
    $pid = (int)(tunnel_run_read()['pid'] ?? 0);
    if ($pid > 0 && tunnel_pid_alive($pid)) {
        if (stripos(PHP_OS_FAMILY, 'Windows') === 0) @shell_exec('taskkill /F /PID ' . $pid . ' 2>NUL');
        else @shell_exec('kill ' . $pid . ' 2>/dev/null');
    }
    tunnel_run_update(function (array $d) { unset($d['startedAt'], $d['by'], $d['pid']); $d['keep'] = false; $d['stoppedAt'] = function_exists('ems_now') ? ems_now() : date('Y-m-d H:i:s'); return $d; });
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
