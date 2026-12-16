<?php
/**
 * 16-12-2026 (plant: "admin password reset krne ke liye kuch do"): sets a new password for a login from the command line
 * of the server PC — for the day the admin password is forgotten or the login is locked. Run it with
 * reset_admin_password.bat (it asks the password twice, hidden, and hands it over in an environment variable, never on
 * the command line). Only on this PC: not reachable from a browser.
 *
 * What it does (the same as Setup → Users → change password): the login's password hash is replaced, its older sign-ins
 * end, and the "too many wrong passwords" wait is cleared. Nothing else in the users list is changed or shown.
 * The users list lives in the shared settings store, so the new password works on both servers.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/auth.php';
require_once __DIR__ . '/../lib/clock.php';

$user = strtolower(trim((string)($argv[1] ?? 'admin')));
$pass = (string)getenv('LP_NEW_PASS');
putenv('LP_NEW_PASS');   // not left behind for anything started after this
if (!preg_match('/^[a-z0-9._-]{1,40}$/', $user)) { fwrite(STDERR, "Login name not valid.\n"); exit(2); }
if ($pass === '') { fwrite(STDERR, "No password given. Run reset_admin_password.bat.\n"); exit(2); }
if ($p = auth_password_problem($pass)) { fwrite(STDERR, "$p.\n"); exit(2); }

try {
    store_update('users', function (array $d) use ($user, $pass) {
        if (!isset($d['users'][$user])) throw new InvalidArgumentException("There is no login named '$user'.");
        $d['users'][$user]['hash'] = password_hash($pass, PASSWORD_DEFAULT);
        $d['users'][$user]['v'] = (int)($d['users'][$user]['v'] ?? 1) + 1;   // its older sign-ins end
        $d['users'][$user]['changedAt'] = ems_now();
        return $d;
    }, ['users' => []]);
    store_update('auth_fail', fn(array $d) => [], []);   // the "too many wrong passwords" wait is over
} catch (Throwable $e) {
    fwrite(STDERR, 'Not changed: ' . $e->getMessage() . "\n");
    exit(1);
}
echo "Done: the password of '$user' is changed. Log in with the new password (on both servers).\n";
