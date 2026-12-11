<?php
/**
 * adminnotes.php (11-12-2026, plant: "admin panel me admin notes krke ek tab do usme sb important chize likh do — admin
 * chahe to kbhi us notes ko delete kr ske, kuch add kr ske").
 * The admin's own notes (store 'admin_notes'): how the servers, the database, the tasks, the tunnel and the updates are set
 * up, and anything else the admin wants to keep. Admin only. Never put a password or a key here: the notes are plain text
 * in the settings database. Seeded once with the setup notes; after that every note can be changed or deleted.
 *
 * GET                                → { ok, doc: { items: [...], log: [...] } }
 * POST { action: 'save', item }      → add (no id) or change one note { id?, cat, title, body, pinned }
 * POST { action: 'delete', id }      → delete one note
 * POST { action: 'reseed' }          → add back the setup notes that are missing (by title); nothing is overwritten
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('admin');
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/adminnotes.php';

$body = store_begin();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$who = (string)($me['user'] ?? 'admin');
$now = ems_now();
$send = function (array $doc) { echo json_encode(['ok' => true, 'doc' => $doc], JSON_UNESCAPED_UNICODE); exit; };

if ($body === null) {
    $doc = store_read('admin_notes');
    if (!isset($doc['items'])) $doc = store_update('admin_notes', fn(array $d) => isset($d['items']) ? $d : an_seed($now));
    $send($doc);
}
$act = (string)($body['action'] ?? '');
if ($act === 'save') {
    $it = is_array($body['item'] ?? null) ? $body['item'] : store_fail(400, 'item missing');
    $new = an_clean_item($it);
    if ($new['title'] === '') store_fail(400, 'A title is needed');
    if (an_secret_like($new['title'] . "\n" . $new['body'])) store_fail(400, 'This looks like a password or a key — do not keep passwords or keys in the notes.');
    $id = preg_match('/^[A-Za-z0-9_-]{1,20}$/', (string)($it['id'] ?? '')) ? (string)$it['id'] : '';
    $send(store_update('admin_notes', fn(array $d) => an_save(isset($d['items']) ? $d : an_seed($now), $new, $id, $who, $now)));
}
if ($act === 'delete') {
    $id = (string)($body['id'] ?? '');
    $send(store_update('admin_notes', fn(array $d) => an_delete($d, $id, $who, $now)));
}
if ($act === 'reseed') {
    $send(store_update('admin_notes', fn(array $d) => an_reseed($d, $now, $who)));
}
store_fail(400, 'Unknown action');
