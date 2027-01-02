<?php
/**
 * The live currency rates for the costing pages (CCM, CCC): ₹ for 1 unit, read by the server from open.er-api.com (free, no key;
 * the source itself gives one new rate a day) and kept an hour in the store 'ccm_fx'. 02-01-2027: out of api/ccm.php, unchanged
 * but for the pause after a failed read.
 */
declare(strict_types=1);
require_once __DIR__ . '/store.php';
require_once __DIR__ . '/clock.php';

/** the live currency rates (₹ for 1 unit), from open.er-api.com, kept an hour in store 'ccm_fx' → array | null */
function ccm_live_fx(bool $force = false): ?array
{
    $c = store_read('ccm_fx', []);
    if (!$force && !empty($c['rates']) && time() - (int)($c['ts'] ?? 0) < 3600) return $c;
    // 02-01-2027: no internet on the server — the last rate is shown, and the next try waits 5 minutes (a page must not hang on it)
    $last = fn() => !empty($c['rates']) ? array_diff_key($c, ['try' => 1]) + ['stale' => true] : null;
    if (!$force && time() - (int)($c['try'] ?? 0) < 300) return $last();
    $get = function (string $url): ?string {
        if (!function_exists('curl_init')) { $r = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 8]])); return $r === false ? null : $r; }
        $h = curl_init($url);
        curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_FOLLOWLOCATION => true]);
        $r = curl_exec($h); $ok = $r !== false && curl_getinfo($h, CURLINFO_HTTP_CODE) === 200; curl_close($h);
        return $ok ? (string)$r : null;
    };
    $raw = $get('https://open.er-api.com/v6/latest/USD') ?? $get('http://open.er-api.com/v6/latest/USD');
    $j = $raw ? json_decode($raw, true) : null;
    $inr = (float)($j['rates']['INR'] ?? 0);
    if (!is_array($j) || ($j['result'] ?? '') !== 'success' || $inr <= 0) {
        try { store_update('ccm_fx', function (array $d) { $d['try'] = time(); return $d; }, []); } catch (Throwable $e) { /* only the pause is lost */ }
        return $last();
    }
    $rates = [];
    foreach (['USD', 'EUR', 'CNY', 'JPY', 'GBP', 'KRW', 'THB', 'SGD', 'AED', 'HKD', 'TWD', 'MYR', 'VND'] as $k) { $v = (float)($j['rates'][$k] ?? 0); if ($v > 0) $rates[$k] = round($inr / $v, 4); }
    $c = ['ts' => time(), 'at' => ems_now(), 'upd' => (string)($j['time_last_update_utc'] ?? ''), 'src' => 'open.er-api.com (ExchangeRate-API)', 'rates' => $rates];
    store_update('ccm_fx', fn() => $c, []);
    return $c;
}
