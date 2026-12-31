<?php
/**
 * dept.php (31-12-2026): the Department Master (lib/dept.php).
 * GET                                                  → { ok, depts, mine, admin }
 * POST { action: 'save', dept, head, phone, email, target, note, team }  the admin, or the login of that department
 * POST { action: 'task', dept, task: { id?, title, owner, every, due } }  a new or changed task
 * POST { action: 'taskdone', dept, id, note }           done today; a repeating task gets its next day
 * POST { action: 'taskoff', dept, id, on }              taken off the list (kept, can be put back)
 * POST { action: 'add' | 'hide', dept, on }             a new department / not shown any more (admin)
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';
require_once __DIR__ . '/../lib/dept.php';

$admin = ($me['role'] ?? '') === 'admin';
$mine = ($me['role'] ?? '') === 'management' && trim((string)($me['dept'] ?? '')) !== '' ? dp_name($me['dept']) : '';
$answer = function (array $d) use ($mine, $admin): string { return (string)json_encode(['ok' => true, 'depts' => (object)($d['depts'] ?? []), 'mine' => $mine, 'admin' => $admin], JSON_UNESCAPED_UNICODE); };
$body = store_begin();
if ($body === null) { store_send($answer(store_read('dept_master'))); exit; }
$dept = dp_name($body['dept'] ?? ''); $act = (string)($body['action'] ?? '');
if ($dept === '') store_fail(400, 'Which department?');
if (!$me || !dp_may($me, $dept)) store_fail(403, 'Only the admin or a login of this department can change it.');
$who = (string)($me['user'] ?? 'admin'); $now = ems_now(); $today = substr($now, 0, 10);
try {
    $fn = null;
    if ($act === 'save') $fn = fn(array $o) => dp_clean($body, $o);
    elseif ($act === 'add' || $act === 'hide') {
        if (!$admin) store_fail(403, 'Only the admin can add or hide a department.');
        $fn = function (array $o) use ($act, $body) { $o['hide'] = $act === 'hide' && !empty($body['on']); return $o; };
    } elseif (in_array($act, ['task', 'taskdone', 'taskoff'], true)) {
        $fn = function (array $o) use ($act, $body, $who, $now, $today) {
            $L = array_values((array)($o['tasks'] ?? [])); $t = (array)($body['task'] ?? []); $id = (string)($act === 'task' ? ($t['id'] ?? '') : ($body['id'] ?? ''));
            $k = null; foreach ($L as $i => $x) if ($id !== '' && ($x['id'] ?? '') === $id) $k = $i;
            if ($act === 'task' && $id === '') {
                if (count($L) >= 300) throw new InvalidArgumentException('300 tasks at most');
                $L[] = dp_task($t, ['by' => $who, 'at' => $now], 't' . bin2hex(random_bytes(5)), $today);
            } elseif ($k === null) throw new InvalidArgumentException('This task is not there any more');
            elseif ($act === 'task') { $L[$k] = dp_task($t, $L[$k], $id, $today); unset($L[$k]['closed']); }
            elseif ($act === 'taskoff') $L[$k]['off'] = !empty($body['on']);
            else {
                if (!empty($L[$k]['closed']) || ($L[$k]['last'] ?? '') === $today) throw new InvalidArgumentException('This task is already done');
                $L[$k]['done'] = array_slice(array_merge([['on' => $today, 'due' => $L[$k]['due'], 'by' => $who, 'note' => dp_txt($body['note'] ?? '', 200)]], (array)($L[$k]['done'] ?? [])), 0, 60);
                $L[$k]['last'] = $today; $n = dp_next((string)$L[$k]['due'], (string)$L[$k]['every'], $today);
                if ($n === '') $L[$k]['closed'] = true; else $L[$k]['due'] = $n;
            }
            $o['tasks'] = $L; return $o;
        };
    } else store_fail(400, 'Unknown action');
    $d = store_update('dept_master', function (array $d) use ($fn, $dept, $who, $now, $act) {
        $d['depts'] = (array)($d['depts'] ?? []);
        if (!isset($d['depts'][$dept]) && count($d['depts']) >= 60) throw new InvalidArgumentException('60 departments at most');
        $d['depts'][$dept] = ['by' => $who, 'at' => $now] + $fn((array)($d['depts'][$dept] ?? []));
        $d['log'] = array_slice(array_merge([['at' => $now, 'by' => $who, 'dept' => $dept, 'what' => $act]], (array)($d['log'] ?? [])), 0, 300);
        return $d;
    });
    echo $answer($d);
} catch (InvalidArgumentException $e) { store_fail(400, $e->getMessage()); }
catch (Throwable $e) { error_log('dept: ' . $e->getMessage()); store_fail(500, 'Could not save. Try again.'); }
