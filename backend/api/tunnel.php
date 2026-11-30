<?php
/**
 * 30-11-2026: remote access (Cloudflare tunnel) from the admin panel — the admin only, and changes only from inside the plant
 * (store_begin refuses every POST that comes in through the remote door).
 *   GET                         → { tunnel: status }
 *   POST {action:'start', mode} → start the quick / the named tunnel
 *   POST {action:'stop'}        → stop it
 *   POST {action:'named', hostname, token?} → save the named tunnel's address and (when given) its token
 *   POST {action:'forget'}      → delete the saved token
 *   POST {action:'remoteWrite', on} → visitors through the tunnel may also save (else read only)
 */
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/tunnel.php';

$body = store_begin();
if (!$me || ($me['role'] ?? '') !== 'admin') store_fail(403, 'Only the admin can manage remote access.');
if ($body === null) { store_send(json_encode(['tunnel' => tunnel_status()], JSON_UNESCAPED_UNICODE)); exit; }

$action = (string)($body['action'] ?? '');
$by = (string)($me['user'] ?? 'admin');
if ($action === 'start') {
    $err = tunnel_start(($body['mode'] ?? '') === 'named' ? 'named' : 'quick', $by);
    if ($err) store_fail(409, $err);
    usleep(1500000);   // cloudflared needs a moment before its process and its address show
} elseif ($action === 'stop') {
    tunnel_stop();
    usleep(600000);
} elseif ($action === 'named') {
    $host = tunnel_host_clean($body['hostname'] ?? '');
    if ((string)($body['hostname'] ?? '') !== '' && $host === '') store_fail(400, 'The address must be a host name such as mes.example.com');
    $tok = $body['token'] ?? '';
    if ($tok !== '' && !tunnel_token_ok($tok)) store_fail(400, 'That does not look like a Cloudflare tunnel token (one long word, copied whole).');
    store_update('tunnel', fn(array $d) => ['hostname' => $host] + $d, []);
    if ($tok !== '') store_update('tunnel_secret', fn(array $d) => ['token' => $tok, 'at' => ems_now(), 'by' => $by], []);
} elseif ($action === 'remoteWrite') {   // 30-11-2026: may a visitor through the tunnel also save?
    $on = !empty($body['on']);
    store_update('tunnel', fn(array $d) => ['remoteWrite' => $on] + $d, []);
} elseif ($action === 'forget') {
    store_update('tunnel_secret', fn(array $d) => [], []);
} else store_fail(400, 'Unknown action');
store_send(json_encode(['ok' => true, 'tunnel' => tunnel_status()], JSON_UNESCAPED_UNICODE));
