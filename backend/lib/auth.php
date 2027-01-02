<?php
/**
 * Login for the dashboard: three roles.
 *   admin       — every page, can change targets, ₹ rates, shift, loss register, users
 *   management  — live lines, all lines summary with export, target comparison (read only); a management login
 *                 can be limited to some lines ("lines": [1, 2]) — e.g. a Line 1 & 2 login, a Line 3 & 4 login
 *   tv          — only the live line animation in TV mode (read only), for the screens at the lines
 *
 * Users live in data/users.json (password hashes only, never the passwords). A login returns a signed token
 * (HMAC-SHA256 with data/auth_secret.key) that the browser sends in the X-EMS-Auth header on every request.
 * Changing a password makes that user's older tokens invalid.
 *
 * Server protection ("enforce") can be switched on by the admin; while it is off, requests without a token are
 * still answered (so an old dashboard build keeps working until `npm run build` is done). A token that is sent
 * is always checked, and every change (POST) needs the admin role once a token is used.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') ini_set('display_errors', '0');   // php.ini has display_errors=On: a warning would break the JSON answer (it still goes to the log)
require_once __DIR__ . '/store.php';
require_once __DIR__ . '/activity.php';
require_once __DIR__ . '/security.php';   // 25-11-2026: only Dixon MES pages, blocked PCs, logins locked to their PCs   // 20-11-2026: logins and changes are written to the activity log for the admin
require_once __DIR__ . '/seen.php';       // 09-12-2026: the PC & IP map (which IP used Dixon MES and when)

const AUTH_ROLES = ['admin', 'management', 'tv'];

/** A login name: 2–20 lower-case letters, digits, - or _ ; or a number (4–15 digits, e.g. an employee or phone no.);
 *  or an e-mail address (23-12-2026, plant: "login create me mail bhi pdh jaye, sirf number bhi"). Always lower case. */
function auth_tv_name(string $u): ?string
{
    $u = strtolower(trim($u));
    if (preg_match('/^[a-z0-9_-]{2,20}$/', $u) || preg_match('/^[0-9]{4,15}$/', $u)) return $u;
    return strlen($u) <= 60 && preg_match('/^[a-z0-9._%+-]{1,40}@[a-z0-9-]{1,30}(\.[a-z0-9-]{1,30})*\.[a-z]{2,10}$/', $u) ? $u : null;
}
const AUTH_TTL = 7 * 24 * 3600;          // a login lasts 7 days on that browser
const AUTH_TTL_TV = 365 * 24 * 3600;     // 16-12-2026 (plant: "TV me ek bar login ho jaye to chalta rhy"): a TV login lasts a year (renewed every day it is on)
function auth_ttl_for(string $role): int { return $role === 'tv' ? AUTH_TTL_TV : AUTH_TTL; }
const AUTH_TV_TTL = 5 * 365 * 24 * 3600; // old TV links (key in the address) were made for 5 years — refused since 16-11-2026 (every screen logs in)
const AUTH_MAX_FAILS = 8;                // wrong passwords per IP …
const AUTH_FAIL_WINDOW = 30;             // … within 30 seconds → wait 30 s (18-12-2026, plant: "10 minute ka wait hata do")

function auth_b64(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
function auth_unb64(string $s): string { return (string)base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4)); }

/** Secret key for the tokens (created once, kept in the protected data folder). */
function auth_secret(): string
{
    $f = store_dir() . '/auth_secret.key';
    if (is_file($f)) { $k = (string)file_get_contents($f); if (strlen($k) >= 32) return $k; }
    if (!is_dir(store_dir())) @mkdir(store_dir(), 0775, true);
    $k = bin2hex(random_bytes(32));
    file_put_contents($f, $k, LOCK_EX);
    return $k;
}

/** { users: { name: {hash, role, display, v} }, enforce: bool } */
function auth_data(): array
{
    $d = store_read('users', ['users' => [], 'enforce' => false]);
    $d['users'] = (array)($d['users'] ?? []);
    $d['enforce'] = !empty($d['enforce']);
    return $d;
}

function auth_token_make(string $user, array $u, ?int $now = null, ?int $ttl = null, int $master = 0): array
{
    $ttl = $ttl ?? auth_ttl_for((string)($u['role'] ?? ''));
    $now = $now ?? time();
    $claims = ['u' => $user, 'r' => $u['role'], 'v' => (int)($u['v'] ?? 1), 'exp' => $now + $ttl];
    if ($master) $claims['m'] = $master;                       // made with the master password of this version
    // 25-11-2026: an office login is bound to the PC it logged in on (a TV login is not: a TV may get a new address)
    if (($u['role'] ?? '') !== 'tv' && PHP_SAPI !== 'cli') $claims['ip'] = sec_ip_tag();
    $p = auth_b64(json_encode($claims));
    return ['token' => $p . '.' . auth_b64(hash_hmac('sha256', $p, auth_secret(), true)), 'exp' => $claims['exp']];
}

/** Claims of a valid token, or null (bad signature, expired, unknown user, password changed). */
function auth_token_check(string $token, ?int $now = null): ?array
{
    $parts = explode('.', $token);
    if (count($parts) !== 2 || strlen($token) > 600) return null;
    [$p, $s] = $parts;
    if (!hash_equals(auth_b64(hash_hmac('sha256', $p, auth_secret(), true)), $s)) return null;
    $c = json_decode(auth_unb64($p), true);
    if (!is_array($c) || ($c['exp'] ?? 0) < ($now ?? time())) return null;
    // no login without typing (16-11-2026): a key that lives longer than a normal login (the old TV links) is refused
    if (($c['exp'] ?? 0) - ($now ?? time()) > auth_ttl_for((string)($c['r'] ?? '')) + 86400) return null;
    $all = auth_data(); $u = $all['users'][$c['u'] ?? ''] ?? null; $m = (int)($c['m'] ?? 0);
    if ($m && ($m !== (int)($all['master']['v'] ?? 0) || empty($all['master']['hash']) || store_remote())) return null;   // master password changed or removed
    if (!$u || (int)($u['v'] ?? 1) !== (int)($c['v'] ?? 0) || $u['role'] !== ($c['r'] ?? '')) return null;
    if (!auth_user_active($u)) return null;                                     // switched off by the admin
    // 25-11-2026: an office key is bound to the PC it was made on — a key copied to another PC, or an older key without
    // its PC (made before this rule), is refused: log in once more
    if (($u['role'] ?? '') !== 'tv' && PHP_SAPI !== 'cli' && (!isset($c['ip']) || !hash_equals((string)$c['ip'], sec_ip_tag()))) return null;
    return ['user' => $c['u'], 'role' => $u['role'], 'display' => ($u['display'] ?? $c['u']) . ($m ? ' (master)' : ''), 'exp' => $c['exp']] + ($m ? ['master' => true] : []) + auth_user_info($u);
}

/** A login switched off by the admin cannot log in (its open logins end at once). Admins are always on. */
function auth_user_active(array $u): bool { return ($u['role'] ?? '') === 'admin' || !array_key_exists('active', $u) || !empty($u['active']); }

/** Pages a management login may open ([] = the pages of Setup → Management view). */
function auth_user_pages(array $u): array
{
    if (($u['role'] ?? '') !== 'management') return [];
    $out = [];
    foreach ((array)($u['pages'] ?? []) as $p) { $p = (string)$p; if (preg_match('/^[a-z][a-z0-9]{1,19}$/', $p) && !in_array($p, $out, true)) $out[] = $p; }
    return $out;
}

/** What the screen needs to know of a login (also in the users list for the admin). */
function auth_user_info(array $u): array
{
    return ['lines' => auth_user_lines($u), 'oleEdit' => auth_ole_edit($u), 'dept' => auth_user_dept($u), 'pages' => auth_user_pages($u), 'rights' => auth_user_rights($u)] + auth_user_pos($u);
}

/**
 * Parts of a page only the admin has until he gives them to a login (28-12-2026):
 *   peday = Plant Efficiency → Day by day (the calendar button and what it opens)
 *   mpstation = Man / Station for a login on the Management view (a login with its own page list has the page ticked there)
 */
const AUTH_RIGHTS = ['peday', 'mpstation'];
function auth_user_rights(array $u): array
{
    if (($u['role'] ?? '') === 'admin') return AUTH_RIGHTS;
    return ($u['role'] ?? '') === 'management' ? array_values(array_intersect(AUTH_RIGHTS, array_map('strval', (array)($u['rights'] ?? [])))) : [];
}

/**
 * Position of a login in the plant (09-12-2026, for the escalation matrix: "admin se login mein role ya position set kar
 * sakun"): position (e.g. Maintenance Engineer), phone / WhatsApp and e-mail. Admin and management logins; TV logins none.
 * A box of the escalation matrix with this role is told to the logins of this position (of that line).
 */
function auth_user_pos(array $u): array
{
    if (($u['role'] ?? '') === 'tv') return ['position' => '', 'phone' => '', 'email' => '', 'punch' => ''];
    return ['position' => auth_pos_txt($u['position'] ?? ''), 'phone' => auth_phone_txt($u['phone'] ?? ''), 'email' => auth_email_txt($u['email'] ?? ''), 'punch' => auth_punch_txt($u['punch'] ?? '')];
}
function auth_pos_txt($v): string { return mb_substr(trim(preg_replace('/\s+/u', ' ', strip_tags((string)$v))), 0, 40); }
function auth_phone_txt($v): string { return substr(trim(preg_replace('/[^0-9+ \-]/', '', (string)$v)), 0, 20); }
/** a mobile number in one writing: "98765 43210" (also from +91 …, 0091 …, 0 …); with another country's code as it was typed; '' = not a mobile number */
function auth_mobile_txt(string $t): string
{
    $t = (string)preg_replace('/^00/', '+', trim($t)); if (!preg_match('/^\+?[0-9][0-9 \-]*$/', $t)) return '';
    $n = (string)preg_replace('/\D/', '', $t); $own = (strlen($n) === 12 && str_starts_with($n, '91')) || (strlen($n) === 11 && $n[0] === '0'); if ($own) $n = substr($n, -10); $l = strlen($n);
    if ($l === 10 && ($own || $t[0] !== '+')) return preg_match('/^[6-9]/', $n) ? substr($n, 0, 5) . ' ' . substr($n, 5) : '';
    return $l >= 10 && $l <= 13 && $t[0] === '+' ? auth_phone_txt($t) : '';
}
function auth_email_txt($v): string { $e = trim((string)$v); return filter_var($e, FILTER_VALIDATE_EMAIL) ? substr($e, 0, 80) : ''; }

function auth_punch_txt($v): string { return substr((string)preg_replace('/[^A-Za-z0-9-]/', '', (string)$v), 0, 15); }

/**
 * 31-12-2026 (plant: "email, punch id, phone number kisi se bhi login ho, password ek rahe"): the login that a typed text means —
 * its user ID first, else the one login with this e-mail, phone (the last 10 digits) or punch ID (zeros in front do not count).
 * Two logins with the same one: none of them (null).
 */
function auth_same_id(array $u, string $typed): bool
{
    if (($u['role'] ?? '') === 'tv') return false;
    $t = strtolower(trim($typed)); if ($t === '') return false;
    if (strtolower(auth_email_txt($u['email'] ?? '')) === $t) return true;
    $pn = strtolower(auth_punch_txt($u['punch'] ?? '')); if ($pn !== '' && ($pn === $t || (ctype_digit($pn) && ctype_digit($t) && ltrim($pn, '0') === ltrim($t, '0')))) return true;
    if (!preg_match('/^[0-9+ \-]+$/', $t)) return false;
    $a = preg_replace('/\D/', '', $t); $b = preg_replace('/\D/', '', auth_phone_txt($u['phone'] ?? ''));
    return strlen($a) >= 10 && strlen($b) >= 10 && substr($a, -10) === substr($b, -10);
}
function auth_find(string $typed, array $users): ?string
{
    $t = strtolower(trim($typed)); if ($t === '') return null;
    if (isset($users[$t])) return $t;
    $hit = []; foreach ($users as $name => $u) if (auth_same_id((array)$u, $t)) $hit[] = (string)$name;
    return count($hit) === 1 ? $hit[0] : null;
}
/** the other login that already uses this e-mail, phone or punch ID (or has it as its user ID), null = free */
function auth_id_taken(string $typed, string $self, array $users): ?string
{
    if (trim($typed) === '') return null;
    foreach ($users as $name => $u) if ((string)$name !== $self && ((string)$name === strtolower(trim($typed)) || auth_same_id((array)$u, $typed))) return (string)$name;
    return null;
}

/**
 * 02-01-2027 (plant: "sab apne login se apne aap apni mail, punch code, mobile number add kar payen"): a login writes its own mobile,
 * e-mail and punch code — what is not sent stays, '' takes it away. One of them = one login (each can be typed to log in), so one
 * that another login has is refused, without saying whose it is. Not for TV logins. Position, lines and pages stay with the admin.
 */
function auth_my_details(array $d, string $user, array $in): array
{
    $u = $d['users'][$user] ?? null; if (!$u) throw new InvalidArgumentException('Unknown user');
    if (($u['role'] ?? '') === 'tv') throw new InvalidArgumentException('A TV login has no mobile, e-mail or punch code.');
    $F = ['phone' => 'mobile number', 'email' => 'e-mail', 'punch' => 'punch code'];
    foreach ($F as $k => $name) {
        if (!array_key_exists($k, $in)) continue;
        $typed = is_scalar($in[$k]) ? trim((string)$in[$k]) : ''; $was = (string)auth_user_pos($u)[$k]; if ($typed === $was) continue;
        if ($k === 'phone') { $v = auth_mobile_txt($typed); if ($typed !== '' && $v === '') throw new InvalidArgumentException('Mobile number: 10 digits beginning with 6, 7, 8 or 9, e.g. 98765 43210.'); }
        elseif ($k === 'email') { $v = auth_email_txt($typed); if ($typed !== '' && $v !== $typed) throw new InvalidArgumentException('The e-mail is not right.'); }
        else { $v = auth_punch_txt($typed); if ($typed !== '' && ($v !== $typed || strlen($v) < 3)) throw new InvalidArgumentException('Punch code: 3 to 15 letters and digits, as on your card.'); }
        if ($v === $was) continue;
        if ($v !== '' && auth_id_taken($v, $user, $d['users']) !== null) throw new InvalidArgumentException("This $name is already on another login. Ask the admin.");
        $d['users'][$user][$k] = $v;
    }
    return $d;
}

/**
 * The master password (31-12-2026, plant: "admin ko ek password do jisse woh saare login kar le"): set by the admin, kept as a hash
 * only. It opens every view and TV login — never an admin login, never from outside the plant — for 12 hours, and what is done
 * with it is written as "(master)". A new or removed master password ends the logins made with it.
 */
const AUTH_TTL_MASTER = 12 * 3600;
function auth_master_ok(string $pass, array $u, array $data): bool
{
    $h = (string)($data['master']['hash'] ?? '');
    return $h !== '' && ($u['role'] ?? '') !== 'admin' && !store_remote() && password_verify($pass, $h);
}
function auth_master_problem(string $p): ?string { return strlen($p) < 10 ? 'Master password must have at least 10 characters' : auth_password_problem($p); }

/**
 * Lines a login may see: [] = every line. Only management logins are limited (admin and TV see every line).
 * Stored as "lines": [1, 2] in users.json; read on every request, so a change by the admin works at once.
 */
function auth_user_lines(array $u): array
{
    if (($u['role'] ?? '') !== 'management') return [];
    $out = [];
    foreach ((array)($u['lines'] ?? []) as $l) { $n = (int)$l; if ($n >= 1 && $n <= 20 && !in_array((string)$n, $out, true)) $out[] = (string)$n; }
    sort($out);
    return $out;
}

/** Department of a management login (it writes the RCA of the losses of that department), '' = none. */
function auth_user_dept(array $u): string { return ($u['role'] ?? '') === 'management' ? mb_substr(trim(strip_tags((string)($u['dept'] ?? ''))), 0, 40) : ''; }

/** A management login that the admin allowed to fill the OLE entries (stoppage, rejection, rework) of its lines. */
function auth_ole_edit(array $u): bool { return ($u['role'] ?? '') === 'management' && !empty($u['oleEdit']); }

/** Cleans a list of line numbers sent by the admin; [] = all lines. */
function auth_clean_lines($v): array
{
    $out = [];
    foreach ((array)$v as $l) { $n = filter_var($l, FILTER_VALIDATE_INT); if ($n !== false && $n >= 1 && $n <= 20 && !in_array((string)$n, $out, true)) $out[] = (string)$n; }
    sort($out);
    return $out;
}

/**
 * Keeps a line-limited login to its lines:
 *  - a request for one line (?line= or ?lineOnly=) of another line is refused (403);
 *  - a single-line request without ?line= gets the login's first line;
 *  - the all-lines answers (all_lines.php, live_lines.php) leave the other lines out (auth_line_ok) and get their own cache key.
 */
const AUTH_MULTI_LINE = ['all_lines.php', 'live_lines.php', 'ole.php', 'kpi.php', 'ui_settings.php', 'auth.php'];
/**
 * 02-12-2026 (plant: "Live lines shows all four lines, even for a login with two lines"): the live screen's reads — the live
 * numbers, the lunch scans and the line settings (shift, targets) — are not limited for any login, unless the admin switches
 * it off (Setup → Access & entry → "Live lines: all four lines for every login"). Reads only; saving stays limited.
 */
const AUTH_LIVE_ALL = ['live_lines.php', 'window_counts.php', 'line_settings.php', 'models.php'];   // models.php: the model list behind the auto target cycles
function auth_live_all(string $script): bool
{
    if (!in_array($script, AUTH_LIVE_ALL, true) || ($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') return false;
    $ui = store_read('ui_settings', []);
    return (($ui['live'] ?? [])['allLines'] ?? true) !== false;
}
function auth_line_scope(?array $me, ?string $script = null): void
{
    $GLOBALS['EMS_LINES_ALLOWED'] = null;
    if (!$me || empty($me['lines'])) return;
    if (auth_live_all($script ?? basename((string)($_SERVER['SCRIPT_NAME'] ?? '')))) return;
    $ok = array_map('intval', $me['lines']);
    $GLOBALS['EMS_LINES_ALLOWED'] = $ok;
    $script = $script ?? basename((string)($_SERVER['SCRIPT_NAME'] ?? ''));
    $refuse = fn(int $n) => auth_fail(403, "This login can see only Line " . implode(' & ', $ok) . " (not Line $n).");
    if (isset($_GET['lineOnly']) && $_GET['lineOnly'] !== '' && !in_array((int)$_GET['lineOnly'], $ok, true)) $refuse((int)$_GET['lineOnly']);
    if (in_array($script, AUTH_MULTI_LINE, true)) { $_GET['_scope'] = implode(',', $ok); return; }   // own cache key
    if (!isset($_GET['line']) || $_GET['line'] === '') $_GET['line'] = (string)$ok[0];
    elseif (!in_array((int)$_GET['line'], $ok, true)) $refuse((int)$_GET['line']);
}

/** True when the logged-in user may see line $id (always true for admin, TV and unlimited logins). */
function auth_line_ok(int $id): bool
{
    $a = $GLOBALS['EMS_LINES_ALLOWED'] ?? null;
    return $a === null || in_array($id, $a, true);
}

function auth_cors(): void
{
    if (headers_sent()) return;
    $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
    // 25-11-2026: no "*" any more — only a Dixon MES page of this server (another site's page cannot read the API)
    if ($origin && store_origin_ok($origin) && sec_from_app()) { header('Access-Control-Allow-Origin: ' . $origin); header('Vary: Origin'); }
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, X-EMS-Write, X-EMS-Auth');
    header('Access-Control-Max-Age: 600');
}

function auth_fail(int $code, string $msg): void
{
    if (!headers_sent()) header('Content-Type: application/json; charset=utf-8');
    $GLOBALS['EMS_FAIL_MSG'] = $msg;                              // the activity log notes why a change was refused
    http_response_code($code);
    echo json_encode(['error' => $msg, 'auth' => $code === 401 ? 'login' : 'denied']);
    exit;
}

/**
 * First line of every API: answers the CORS preflight, checks the login and the role.
 * $need = 'view' (any logged-in user) or 'admin'; $postOk = true lets the endpoint check POSTs of other roles itself. Returns the user (or null when protection is off and no token came).
 */
function auth_guard(string $need = 'view', bool $postOk = false): ?array
{
    if (PHP_SAPI === 'cli') return null;                          // command-line jobs (backup sync, tests)
    auth_cors();
    $m = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($m === 'OPTIONS') { http_response_code(204); exit; }
    // 13-12-2026: the production server asks this (development) server for a line it cannot reach — its backup copy (lib/peer.php)
    if (isset($_SERVER['HTTP_X_EMS_PEER'])) {
        require_once __DIR__ . '/peer.php';
        $kf = store_dir() . '/release/key.txt';
        $key = is_file($kf) ? trim((string)@file_get_contents($kf)) : '';
        if (!peer_request_ok((string)$_SERVER['HTTP_X_EMS_PEER'], $key, $m, basename((string)($_SERVER['SCRIPT_NAME'] ?? '')), store_private_ip(store_client_ip()))) auth_fail(403, 'Not allowed.');
        $GLOBALS['EMS_LINES_ALLOWED'] = null;
        return ['user' => 'peer', 'name' => 'Production server', 'role' => 'view', 'lines' => []];
    }
    $tok = (string)($_SERVER['HTTP_X_EMS_AUTH'] ?? '');
    $me = $tok !== '' ? auth_token_check($tok) : null;
    if ($tok !== '' && !$me) auth_fail(401, 'Your login has expired. Please log in again.');
    sec_check($me);                                               // 25-11-2026: Dixon MES page, blocked PC, login locked to its PCs (lib/security.php)
    if ($m === 'POST') activity_watch($me);                       // every change (also a refused one) → activity log (lib/activity.php)
    if (!$me) {
        auth_fail(401, 'Please log in.');                          // 25-11-2026: always — no data without a login (protection cannot be switched off)
    }
    // $postOk: the endpoint itself decides who may change what (ole.php: line logins allowed by the admin)
    if (($need === 'admin' || ($m === 'POST' && !$postOk)) && $me['role'] !== 'admin') auth_fail(403, 'Only the admin can do this.');
    auth_line_scope($me);
    if (function_exists('seen_touch')) seen_touch($me);           // 09-12-2026: the PC & IP map (lib/seen.php) — at most once a minute an IP
    return $me;
}

/* ───────────── login throttle ───────────── */

function auth_throttled(string $ip, ?int $now = null): bool
{
    $now = $now ?? time();
    $f = store_read('auth_fail');
    $list = array_filter((array)($f[$ip] ?? []), fn($t) => $t > $now - AUTH_FAIL_WINDOW);
    return count($list) >= AUTH_MAX_FAILS;
}

function auth_note_fail(string $ip, ?int $now = null): void
{
    $now = $now ?? time();
    store_update('auth_fail', function (array $d) use ($ip, $now) {
        foreach ($d as $k => $list) { $d[$k] = array_values(array_filter((array)$list, fn($t) => $t > $now - AUTH_FAIL_WINDOW)); if (!$d[$k]) unset($d[$k]); }
        $d[$ip][] = $now;
        return $d;
    });
}

/** Password rules: 6–72 characters (01-12-2026: 6, was 8 — the admin's choice), at least one letter and one digit. Returns an error text or null. */
function auth_password_problem(string $p): ?string
{
    if (strlen($p) < 6) return 'Password must have at least 6 characters';
    if (strlen($p) > 72) return 'Password is too long (max 72 characters)';
    if (!preg_match('/[A-Za-z]/', $p) || !preg_match('/\d/', $p)) return 'Password needs at least one letter and one digit';
    return null;
}
