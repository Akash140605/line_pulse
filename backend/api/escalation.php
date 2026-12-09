<?php
/**
 * escalation.php — the machine breakdown escalation matrix (lib/esc.php).
 *
 * GET                      → { types, matrices, updatedAt, updatedBy, history }   (any login: the dashboard reads it)
 * POST (admin login only)  { "action": "save", "matrix": {types, matrices}, "what": "…" }   or   { "action": "reset" }
 * Kept in the software's store ('esc_matrix'); the line databases are not touched.
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard();
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/esc.php';

$body = store_begin();
if ($body === null) {
    $d = store_read('esc_matrix');
    store_send(json_encode(esc_out(esc_clean($d ?: esc_default())) + ['updatedAt' => $d['updatedAt'] ?? null, 'updatedBy' => $d['updatedBy'] ?? null,
        'history' => array_slice((array)($d['history'] ?? []), 0, 30)], JSON_UNESCAPED_UNICODE));
    exit;
}
if (!$me || ($me['role'] ?? '') !== 'admin') store_fail(403, 'Only the admin can change the escalation matrix. Please log in as admin.');
$action = (string)($body['action'] ?? '');
if ($action !== 'save' && $action !== 'reset') store_fail(400, 'Unknown action');
$clean = esc_clean($action === 'reset' ? esc_default() : (array)($body['matrix'] ?? []));
$who = (string)($me['user'] ?? 'admin');
$now = ems_now();
$what = $action === 'reset' ? 'Back to the plant default' : (esc_txt($body['what'] ?? '', 120) ?: 'Matrix saved');
$out = store_update('esc_matrix', function (array $d) use ($clean, $who, $now, $what) {
    $h = array_slice((array)($d['history'] ?? []), 0, 29);
    array_unshift($h, ['at' => $now, 'by' => $who, 'what' => $what]);
    return $clean + ['updatedAt' => $now, 'updatedBy' => $who, 'history' => $h];
});
echo json_encode(esc_out(esc_clean($out)) + ['updatedAt' => $now, 'updatedBy' => $who, 'history' => $out['history']], JSON_UNESCAPED_UNICODE);
