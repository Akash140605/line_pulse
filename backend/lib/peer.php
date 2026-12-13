<?php
/**
 * 13-12-2026 (plant: "hum to backup le rahe the na" — the OLE calendar on .162 stayed blank on a Sunday with the line
 * servers off): the backup copies of the line databases are made on the development server (.111, EMS_Backup_Line<N>).
 * The production server (.162) has none, so a line that is down left its numbers empty there.
 *
 * Now a server with config/release.php (the production host; it already knows the development server's address and its
 * release key) asks the development server for that one line when the line itself does not answer. The development
 * server answers from its backup copy (or from the line, if it reaches it). Never the other way round, and a peer
 * request is never passed on again (no loop).
 *
 *  - Request: GET <dev>/backend/api/all_lines.php?…&lineOnly=N with the header  X-EMS-Peer: <release key>
 *  - Accepted only from the plant network, only for GET, only for the scripts in PEER_SCRIPTS, and only with the key the
 *    development server made itself (data/release/key.txt) — the same key the host uses for its updates.
 *  - The answer is marked backup (never kept in the response cache), with 'peer' => host so the screen can say where it came from.
 */

const PEER_SCRIPTS = ['all_lines.php'];
const PEER_TIMEOUT = 25;   // seconds for one line's answer from the development server

/** this request came from the other server (a peer answer is never asked of a peer again) */
function peer_is_request(): bool { return isset($_SERVER['HTTP_X_EMS_PEER']); }

/** Is this request a valid peer request? (the development server: key.txt; the host has no key.txt → never) */
function peer_request_ok(string $sent, string $key, string $method, string $script, bool $privateIp): bool
{
    return $privateIp && $method === 'GET' && strlen($key) >= 20 && $sent !== '' && hash_equals($key, $sent)
        && in_array($script, PEER_SCRIPTS, true);
}

/** the development server's api folder + the key, from config/release.php — or null (this is the development server) */
function peer_cfg(): ?array
{
    if (array_key_exists('EMS_PEER_CFG', $GLOBALS)) return $GLOBALS['EMS_PEER_CFG'];   // tests
    static $c = false;
    if ($c !== false) return $c;
    $c = null;
    $f = __DIR__ . '/../config/release.php';
    if (!is_file($f)) return null;
    $x = @include $f;
    $src = is_array($x) ? (string)($x['source'] ?? '') : '';
    $key = is_array($x) ? (string)($x['key'] ?? '') : '';
    if (strlen($key) < 20 || !preg_match('#^(https?://[A-Za-z0-9.\-]+(:\d+)?/.*/api/)release\.php#', $src, $m)) return null;
    return $c = ['api' => $m[1], 'key' => $key, 'host' => (string)parse_url($src, PHP_URL_HOST)];
}

/** the query of this request for one line, asked of the peer (only the known period / setting parameters) */
function peer_query(array $get, int $line): string
{
    $keep = ['start', 'end', 'date', 'only', 'cmin', 'cmax', 'gmin', 'gmax', 'sv'];
    $q = [];
    foreach ($keep as $k) if (isset($get[$k]) && is_scalar($get[$k])) $q[$k] = (string)$get[$k];
    $q['lineOnly'] = (string)$line;
    return http_build_query($q);
}

/** one line's row from the peer's answer, if it is a good one (ok, same line) — else null */
function peer_pick_row($json, int $line): ?array
{
    if (!is_array($json) || !is_array($json['lines'] ?? null)) return null;
    foreach ($json['lines'] as $r) {
        if (is_array($r) && (string)($r['line'] ?? '') === (string)$line && !empty($r['ok'])) return $r;
    }
    return null;
}

/** Ask the development server for one line of all_lines.php → the row (marked 'peer') or null */
function peer_line_row(string $script, array $get, int $line): ?array
{
    if (peer_is_request()) return null;
    $cfg = peer_cfg();
    if (!$cfg) return null;
    $url = $cfg['api'] . $script . '?' . peer_query($get, $line);
    $raw = null;
    if (!empty($GLOBALS['PEER_HTTP'])) {
        $raw = ($GLOBALS['PEER_HTTP'])($url, $cfg['key']);   // tests
    } elseif (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => PEER_TIMEOUT,
            CURLOPT_HTTPHEADER => ['X-EMS-Peer: ' . $cfg['key'], 'Accept: application/json', 'Accept-Encoding: identity'], CURLOPT_FOLLOWLOCATION => false]);
        $out = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        $raw = ($out !== false && $code === 200) ? (string)$out : null;
    }
    if ($raw === null) return null;
    $row = peer_pick_row(json_decode($raw, true), $line);
    if (!$row) return null;
    $row['peer'] = $cfg['host'];
    if (empty($row['backup'])) $row['backup'] = ['upTo' => null, 'syncedAt' => null];
    $row['backup']['kind'] = 'peer';
    return $row;
}
