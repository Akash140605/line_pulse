<?php
/**
 * geo.php (09-12-2026, plant: "current latitude longitude ke according bana do") — a PC tells where its browser says it
 * is, for the admin's PC & IP map (real map). Any login (not a TV screen) may send ITS OWN place only; it is kept on the
 * PC's own note in data/seen (lib/seen.php). The browser asks the user first and only on https (the remote link) or
 * localhost. The line databases are not touched.
 *   POST { lat, lon, acc }   → { ok, ip }
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/seen.php';

$body = store_begin();
if ($body === null) store_fail(405, 'Send the place with POST');
if (!$me) store_fail(401, 'Please log in.');
if (($me['role'] ?? '') === 'tv') store_fail(403, 'A TV screen does not send its place.');
$g = seen_geo_clean($body);
if (!$g) store_fail(400, 'lat and lon must be numbers (latitude −90…90, longitude −180…180)');
$ip = store_client_ip();
if (!seen_geo_put($me, $g, $ip)) store_fail(500, 'Could not keep the place');
echo json_encode(['ok' => true, 'ip' => $ip], JSON_UNESCAPED_UNICODE);
