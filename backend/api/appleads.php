<?php
/**
 * appleads.php (12-12-2026) — the "Install app" form (lib/appleads.php).
 * POST { name, email, mobile, device, how }  → anyone (also on the login screen, also through the remote door):
 *                                              { ok, url } — url: this server's https address for the install, if a tunnel runs
 * GET                                        → admin: { ok, items: [...] } newest first
 * POST { action: 'delete', id }              → admin: delete one row
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/appleads.php';

$m = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$peek = $m === 'POST' ? json_decode((string)file_get_contents('php://input'), true) : null;
if ($m === 'OPTIONS') { store_begin(); }
if ($m !== 'POST' || (is_array($peek) && isset($peek['action']))) {
    $me = auth_guard('admin');
    $body = store_begin();
    if ($body === null) {
        $items = array_reverse(array_values((array)(store_read('app_leads')['items'] ?? [])));
        store_send(json_encode(['ok' => true, 'items' => $items], JSON_UNESCAPED_UNICODE)); exit;
    }
    if (($body['action'] ?? '') === 'delete') {
        $id = (string)($body['id'] ?? '');
        store_update('app_leads', fn(array $d) => al_delete($d, $id));
        store_send(json_encode(['ok' => true], JSON_UNESCAPED_UNICODE)); exit;
    }
    store_fail(400, 'Unknown action');
}

// the form: no login needed
$body = store_begin();
$lead = al_clean((array)$body);
if (is_string($lead)) store_fail(400, $lead);
$ip = store_client_ip();
$now = time();
$host = mb_substr(preg_replace('/[^A-Za-z0-9.:\-]/', '', (string)($_SERVER['HTTP_HOST'] ?? '')), 0, 120);
$busy = false;
store_update('app_leads', function (array $d) use ($lead, $ip, $now, $host, &$busy) {
    if (al_throttled($d, $ip, $now)) { $busy = true; return $d; }
    return al_add($d, $lead, $ip, $now, ems_now(), $host);
});
if ($busy) store_fail(429, 'Too many forms from this phone — please try again after some time.');
$url = null;
try { require_once __DIR__ . '/../lib/tunnel.php'; $st = tunnel_status(); if (!empty($st['url'])) $url = rtrim((string)$st['url'], '/') . '/ems-dashboard/frontend/dist/'; } catch (Throwable $e) { $url = null; }
store_send(json_encode(['ok' => true, 'url' => $url], JSON_UNESCAPED_UNICODE));
