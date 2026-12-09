<?php
/**
 * seen.php — which PC (IP) used Dixon MES and when (09-12-2026, plant: "admin mein ek do — jis location par IP hai uska map
 * aaye aur blink kare agar active hai"). Every logged-in request touches one small file per IP in data/seen/ (at most
 * once a minute an IP), with the login, its role and the browser — no data of the lines. lib/auth.php auth_guard calls it;
 * api/devices.php reads the list for the IP map (Setup → PC & IP map, admin).
 */
declare(strict_types=1);

const SEEN_EVERY = 60;   // seconds between two writes of one IP

function seen_dir(): string { return store_dir() . '/seen'; }
function seen_file(string $ip): string { return seen_dir() . '/' . preg_replace('/[^0-9A-Za-z]/', '_', $ip) . '.json'; }

/** this request's PC was seen (never breaks a request) */
function seen_touch(?array $me): void
{
    try {
        if (PHP_SAPI === 'cli' || !$me) return;
        $ip = function_exists('store_client_ip') ? store_client_ip() : (string)($_SERVER['REMOTE_ADDR'] ?? '');
        if ($ip === '') return;
        $f = seen_file($ip);
        if (is_file($f) && time() - (int)@filemtime($f) < SEEN_EVERY) return;
        if (!is_dir(seen_dir()) && !@mkdir(seen_dir(), 0775, true) && !is_dir(seen_dir())) return;
        $old = is_file($f) ? (json_decode((string)@file_get_contents($f), true) ?: []) : [];
        $user = (string)($me['user'] ?? '');
        $users = array_values(array_unique(array_merge([$user], array_slice((array)($old['users'] ?? []), 0, 7))));
        $row = ['ip' => $ip, 'user' => $user, 'display' => mb_substr((string)($me['display'] ?? $user), 0, 40), 'role' => (string)($me['role'] ?? ''),
            'ua' => mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 200), 'remote' => function_exists('store_remote') && store_remote(),
            'at' => function_exists('ems_now') ? ems_now() : date('Y-m-d H:i:s'), 't' => time(), 'first' => $old['first'] ?? date('Y-m-d H:i:s'), 'users' => $users,
            'hits' => (int)($old['hits'] ?? 0) + 1] + (isset($old['geo']) && is_array($old['geo']) ? ['geo' => $old['geo']] : []);
        @file_put_contents($f, json_encode($row, JSON_UNESCAPED_UNICODE), LOCK_EX);
    } catch (Throwable $e) { /* never in the way of a request */ }
}

/** 09-12-2026 (plant: "current latitude longitude ke according"): where this PC's browser says it is — only a page on
 *  https (the remote link) or localhost may ask the browser; kept on the PC's own note (data/seen) with the login. */
function seen_geo_clean($in): ?array
{
    if (!is_array($in)) return null;
    $lat = $in['lat'] ?? null; $lon = $in['lon'] ?? null; $acc = $in['acc'] ?? null;
    if (!is_numeric($lat) || !is_numeric($lon)) return null;
    $lat = (float)$lat; $lon = (float)$lon;
    if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180 || ($lat == 0.0 && $lon == 0.0)) return null;
    return ['lat' => round($lat, 6), 'lon' => round($lon, 6), 'acc' => is_numeric($acc) ? max(0, min(100000, (int)round((float)$acc))) : null];
}
function seen_geo_put(?array $me, array $geo, string $ip): bool
{
    if (!$me || $ip === '') return false;
    if (!is_dir(seen_dir()) && !@mkdir(seen_dir(), 0775, true) && !is_dir(seen_dir())) return false;
    $f = seen_file($ip);
    $old = is_file($f) ? (json_decode((string)@file_get_contents($f), true) ?: []) : [];
    $user = (string)($me['user'] ?? '');
    $now = function_exists('ems_now') ? ems_now() : date('Y-m-d H:i:s');
    $row = $old + ['ip' => $ip, 'user' => $user, 'display' => mb_substr((string)($me['display'] ?? $user), 0, 40), 'role' => (string)($me['role'] ?? ''),
        'ua' => mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 200), 'remote' => function_exists('store_remote') && store_remote(), 'at' => $now, 't' => time(), 'first' => $now, 'users' => [$user], 'hits' => 1];
    $row['geo'] = $geo + ['at' => $now, 'user' => $user];
    return @file_put_contents($f, json_encode($row, JSON_UNESCAPED_UNICODE), LOCK_EX) !== false;
}

/** every IP seen: [{ip, user, display, role, ua, remote, at, ago (seconds), first, users, hits}] newest first */
function seen_list(): array
{
    $out = [];
    foreach (glob(seen_dir() . '/*.json') ?: [] as $f) {
        $r = json_decode((string)@file_get_contents($f), true);
        if (!is_array($r) || empty($r['ip'])) continue;
        $r['ago'] = max(0, time() - (int)@filemtime($f));
        $out[] = $r;
    }
    usort($out, fn($a, $b) => $a['ago'] <=> $b['ago']);
    return $out;
}

/** the map of the admin: places {ip: {name, x, y, note}} and zones [{id, name, x, y, w, h, color}] (x, y, w, h in % of the map) */
function seen_map_clean($in): array
{
    $in = is_array($in) ? $in : [];
    $t = fn($v, $n) => mb_substr(trim(preg_replace('/[\x00-\x1F\x7F<>]/u', '', (string)$v) ?? ''), 0, $n);
    $p = fn($v) => max(0.0, min(100.0, round((float)$v, 2)));
    $places = [];
    foreach ((array)($in['places'] ?? []) as $ip => $x) {
        $ip = $t($ip, 45); if ($ip === '' || !preg_match('/^[0-9A-Fa-f:.]+$/', $ip) || !is_array($x)) continue;
        $places[$ip] = ['name' => $t($x['name'] ?? '', 40), 'note' => $t($x['note'] ?? '', 80)] + (isset($x['x'], $x['y']) && is_numeric($x['x']) && is_numeric($x['y']) ? ['x' => $p($x['x']), 'y' => $p($x['y'])] : [])
            + (($g = seen_geo_clean($x)) ? ['lat' => $g['lat'], 'lon' => $g['lon']] : []);
        if (count($places) >= 300) break;
    }
    $zones = [];
    foreach (array_slice((array)($in['zones'] ?? []), 0, 30) as $i => $z) {
        if (!is_array($z)) continue;
        $name = $t($z['name'] ?? '', 30); if ($name === '') continue;
        $zones[] = ['id' => $t($z['id'] ?? ('z' . $i), 20) ?: 'z' . $i, 'name' => $name, 'x' => $p($z['x'] ?? 0), 'y' => $p($z['y'] ?? 0), 'w' => max(3.0, $p($z['w'] ?? 20)), 'h' => max(3.0, $p($z['h'] ?? 20)),
            'color' => preg_match('/^#[0-9A-Fa-f]{6}$/', (string)($z['color'] ?? '')) ? (string)$z['color'] : '#1F3864']
            + (($g = seen_geo_clean($z)) ? ['lat' => $g['lat'], 'lon' => $g['lon']] : []);
    }
    // the real map (latitude / longitude): its centre, zoom and look
    $c = seen_geo_clean($in['geo'] ?? null);
    $geo = $c ? ['lat' => $c['lat'], 'lon' => $c['lon'], 'zoom' => max(3, min(19, (int)($in['geo']['zoom'] ?? 17))), 'style' => ($in['geo']['style'] ?? '') === 'street' ? 'street' : 'sat'] : null;
    return ['places' => (object)$places, 'zones' => $zones] + ($geo ? ['geo' => $geo] : []);
}
