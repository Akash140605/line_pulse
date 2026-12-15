<?php
/**
 * skill_matrix.php (14-12-2026, plant: "skill compliance ka tab — isko manage karna, update karna"). The skill matrices
 * (store 'skill_matrix'): { matrices: { id: { id, name, title, asOf, skills: [{k, name, group}], emps: [{ id, name, code,
 * stage, qual, exp, req: {k: 0..4}, pres: {k: 0..4}, level?, note? }], history: [{ month, at, by, pct, n, people: {id: pct}}],
 * updatedBy, updatedAt } }, log: [...] }.
 *
 * GET                                   → { ok, doc }
 * POST { action: 'save', matrix }        → admin, or a management login that fills entries (oleEdit)
 * POST { action: 'delete', id }          → admin
 * 15-12-2026 (plant: "skill compliance me quiz daal do"): quiz = { mid: { bank: { skillK: [{ id, q, opts: [2..4], ans }] } },
 *   results: [{ id, at, by, mid, skill, skillName, emp, empName, code, n, right, pct, pass }] }
 * POST { action: 'quizbank', mid, skill, questions }  → admin / entry login: the questions of one skill
 * POST { action: 'quizresult', mid, skill, emp, answers: { qid: optionIndex } } → any login: marked here, kept
 * GET for a login that cannot edit: the right answers are left out of the bank
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
$me = auth_guard('view', true);
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/clock.php';

$body = store_begin();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$send = function (array $doc) { echo json_encode(['ok' => true, 'doc' => $doc + ['matrices' => [], 'log' => [], 'changes' => []]], JSON_UNESCAPED_UNICODE); exit; };
$role = (string)($me['role'] ?? '');
$isAdmin = $role === 'admin';
$canEdit = $isAdmin || ($role === 'management' && !empty($me['oleEdit']));
if ($body === null) {
    $d = store_read('skill_matrix');
    if (!$canEdit) foreach ((array)($d['quiz'] ?? []) as $qm => $qx) if (is_array($qx['bank'] ?? null)) foreach ($qx['bank'] as $sk => $list) foreach ((array)$list as $i => $q) unset($d['quiz'][$qm]['bank'][$sk][$i]['ans']);
    $send($d);
}
// 15-12-2026 (plant: "har station ke char question, 60% passing, usi ke according unskilled / semi ... decide hoga"): 4
// questions, pass 60 %; the score sets the person's present level of that station (4 right = ● … 1 right = ◔, 0 = ○) — the
// skill level of the person (Highly Skilled / Skilled / Semi Skilled / Trainee) then follows from the matrix
$PASS = 60;
/**
 * 15-12-2026 (plant: "revision history ka tab do — kaun sa banda kab kab change hua, improve hua"): every change of a person
 * on a save or a quiz, kept: { at, by, matrix, emp, name, code, kind (added | removed | field | skill | req | quiz), field,
 * skill, skillName, from, to }. A skill going up is an improvement.
 */
function sm_changes(array $old, array $new, string $mid, string $who, string $now): array
{
    $out = [];
    $sk = []; foreach (array_merge((array)($old['skills'] ?? []), (array)($new['skills'] ?? [])) as $s) if (isset($s['k'])) $sk[$s['k']] = (string)($s['name'] ?? $s['k']);
    $o = []; foreach ((array)($old['emps'] ?? []) as $e) if (isset($e['id'])) $o[$e['id']] = $e;
    $n = []; foreach ((array)($new['emps'] ?? []) as $e) if (isset($e['id'])) $n[$e['id']] = $e;
    $base = fn($e) => ['at' => $now, 'by' => $who, 'matrix' => $mid, 'emp' => (string)$e['id'], 'name' => (string)($e['name'] ?? ''), 'code' => (string)($e['code'] ?? '')];
    foreach ($n as $eid => $e) {
        if (!isset($o[$eid])) { $out[] = $base($e) + ['kind' => 'added', 'to' => (string)($e['stage'] ?? '')]; continue; }
        $p = $o[$eid];
        foreach (['name' => 'Name', 'code' => 'Code', 'stage' => 'Stage', 'qual' => 'Qualification', 'exp' => 'Experience', 'line' => 'Line', 'level' => 'Skill level (by hand)', 'note' => 'Note'] as $f => $label) {
            $a = (string)($p[$f] ?? ''); $b = (string)($e[$f] ?? '');
            if ($a !== $b) $out[] = $base($e) + ['kind' => 'field', 'field' => $label, 'from' => $a, 'to' => $b];
        }
        foreach ((array)($e['pres'] ?? []) as $k => $v) { $a = (int)($p['pres'][$k] ?? 0); if ($a !== (int)$v) $out[] = $base($e) + ['kind' => 'skill', 'skill' => (string)$k, 'skillName' => $sk[$k] ?? (string)$k, 'from' => $a, 'to' => (int)$v]; }
        foreach ((array)($e['req'] ?? []) as $k => $v) { $a = (int)($p['req'][$k] ?? 4); if ($a !== (int)$v) $out[] = $base($e) + ['kind' => 'req', 'skill' => (string)$k, 'skillName' => $sk[$k] ?? (string)$k, 'from' => $a, 'to' => (int)$v]; }
    }
    foreach ($o as $eid => $e) if (!isset($n[$eid])) $out[] = $base($e) + ['kind' => 'removed', 'from' => (string)($e['stage'] ?? '')];
    return $out;
}

if ((string)($body['action'] ?? '') === 'quizresult') {   // any login (an operator takes the quiz on the supervisor's screen)
    $txt0 = fn($v, int $max) => mb_substr(trim((string)preg_replace('/[\x00-\x1F\x7F<>]+/u', ' ', strip_tags((string)$v))), 0, $max);
    $mid = preg_match('/^[A-Za-z0-9_-]{1,40}$/', (string)($body['mid'] ?? '')) ? (string)$body['mid'] : store_fail(400, 'matrix missing');
    $sk = preg_match('/^[A-Za-z0-9_-]{1,40}$/', (string)($body['skill'] ?? '')) ? (string)$body['skill'] : store_fail(400, 'skill missing');
    $eid = preg_match('/^[A-Za-z0-9_-]{1,40}$/', (string)($body['emp'] ?? '')) ? (string)$body['emp'] : store_fail(400, 'person missing');
    $ans = is_array($body['answers'] ?? null) ? $body['answers'] : [];
    $who0 = (string)($me['user'] ?? '');
    $now0 = ems_now();
    // checked and marked on the stored bank first (nothing is thrown inside the store update)
    $d0 = store_read('skill_matrix');
    $m = $d0['matrices'][$mid] ?? null; if (!$m) store_fail(404, 'Skill matrix not found');
    $emp = null; foreach ($m['emps'] ?? [] as $e) if (($e['id'] ?? '') === $eid) $emp = $e;
    $skill = null; foreach ($m['skills'] ?? [] as $x) if (($x['k'] ?? '') === $sk) $skill = $x;
    if (!$emp || !$skill) store_fail(404, 'Person or skill not found');
    $bank = []; foreach ((array)($d0['quiz'][$mid]['bank'][$sk] ?? []) as $q) $bank[(string)$q['id']] = $q;
    $n = 0; $right = 0; $wrong = [];
    foreach (array_slice($ans, 0, 20, true) as $qid => $pick) { if (!isset($bank[(string)$qid])) continue; $n++; if ((int)$pick === (int)$bank[(string)$qid]['ans']) $right++; else $wrong[] = (string)$qid; }
    if ($n === 0) store_fail(400, 'No answer to mark');
    $pct = (int)round($right / $n * 100);
    $r = ['id' => substr(md5($mid . $sk . $eid . microtime()), 0, 12), 'at' => $now0, 'by' => $who0, 'mid' => $mid, 'skill' => $sk, 'skillName' => $txt0($skill['name'] ?? $sk, 40),
        'emp' => $eid, 'empName' => $txt0($emp['name'] ?? '', 60), 'code' => $txt0($emp['code'] ?? '', 20), 'n' => $n, 'right' => $right, 'pct' => $pct, 'pass' => $pct >= $PASS, 'wrong' => $wrong];
    $lvl = max(0, min(4, (int)round($pct / 25)));
    $r['level'] = $lvl; $r['prev'] = (int)($emp['pres'][$sk] ?? 0);
    $out = store_update('skill_matrix', function (array $d) use ($r, $mid, $eid, $sk, $lvl, $who0, $now0) {
        // the present level of this station = the quiz score; a level written by hand over the person is dropped
        if (isset($d['matrices'][$mid]['emps']) && is_array($d['matrices'][$mid]['emps'])) {
            foreach ($d['matrices'][$mid]['emps'] as $i => $e) {
                if (($e['id'] ?? '') !== $eid) continue;
                $prev = (int)($e['pres'][$sk] ?? 0);
                $d['matrices'][$mid]['emps'][$i]['pres'][$sk] = $lvl;
                // 15-12-2026: the quiz in the revision history too (the level it set, from → to)
                $skn = $sk; foreach ((array)($d['matrices'][$mid]['skills'] ?? []) as $s0) if (($s0['k'] ?? '') === $sk) $skn = (string)($s0['name'] ?? $sk);
                $ch0 = ['at' => $now0, 'by' => $who0, 'matrix' => $mid, 'emp' => $eid, 'name' => (string)($e['name'] ?? ''), 'code' => (string)($e['code'] ?? ''), 'kind' => 'quiz', 'skill' => $sk, 'skillName' => $skn, 'from' => $prev, 'to' => $lvl];
                $d['changes'] = array_slice(array_merge([$ch0], is_array($d['changes'] ?? null) ? $d['changes'] : []), 0, 5000);
                unset($d['matrices'][$mid]['emps'][$i]['level']);
            }
            $d['matrices'][$mid]['updatedBy'] = $who0; $d['matrices'][$mid]['updatedAt'] = $now0;
        }
        $d['quiz'] = is_array($d['quiz'] ?? null) ? $d['quiz'] : [];
        $res = is_array($d['quiz']['results'] ?? null) ? $d['quiz']['results'] : [];
        array_unshift($res, $r);
        $d['quiz']['results'] = array_slice($res, 0, 3000);
        return $d;
    });
    $out['lastQuiz'] = $r;
    $last = $out['lastQuiz'] ?? null;
    if (!$canEdit) foreach ((array)($out['quiz'] ?? []) as $qm => $qx) if (is_array($qx['bank'] ?? null)) foreach ($qx['bank'] as $sk2 => $list) foreach ((array)$list as $i => $q) unset($out['quiz'][$qm]['bank'][$sk2][$i]['ans']);
    echo json_encode(['ok' => true, 'result' => $last, 'doc' => $out + ['matrices' => [], 'log' => []]], JSON_UNESCAPED_UNICODE); exit;
}
if (!$canEdit) store_fail(403, 'Only the admin or a login that fills entries can change the skill matrix.');
$who = (string)($me['user'] ?? 'admin');
$now = ems_now();
$txt = fn($v, int $max) => mb_substr(trim((string)preg_replace('/[\x00-\x1F\x7F<>]+/u', ' ', strip_tags((string)$v))), 0, $max);
$id = fn($v) => preg_match('/^[A-Za-z0-9_-]{1,40}$/', (string)$v) ? (string)$v : '';
$lv = fn($v) => max(0, min(4, (int)$v));

$act = (string)($body['action'] ?? '');
if ($act === 'save') {
    $m = is_array($body['matrix'] ?? null) ? $body['matrix'] : store_fail(400, 'matrix missing');
    $mid = $id($m['id'] ?? '') ?: store_fail(400, 'matrix id missing');
    $skills = [];
    foreach (array_slice((array)($m['skills'] ?? []), 0, 60) as $s) {
        $k = $id($s['k'] ?? ''); if ($k === '') continue;
        $skills[] = ['k' => $k, 'name' => $txt($s['name'] ?? $k, 40), 'group' => in_array($s['group'] ?? '', ['Critical', 'Technical'], true) ? $s['group'] : 'Technical'];
    }
    $keys = array_column($skills, 'k');
    $emps = [];
    foreach (array_slice((array)($m['emps'] ?? []), 0, 500) as $e) {
        $eid = $id($e['id'] ?? ''); if ($eid === '') continue;
        $req = []; $pres = [];
        foreach ($keys as $k) { $req[$k] = $lv($e['req'][$k] ?? 4); $pres[$k] = $lv($e['pres'][$k] ?? 0); }
        $row = ['id' => $eid, 'name' => $txt($e['name'] ?? '', 60), 'code' => $txt($e['code'] ?? '', 20), 'stage' => $txt($e['stage'] ?? '', 60), 'qual' => $txt($e['qual'] ?? '', 40),
            'line' => preg_match('/^[1-9]$/', (string)($e['line'] ?? '')) ? (string)$e['line'] : '',   // 15-12-2026: the line of the person (line-wise view)
            'exp' => is_numeric($e['exp'] ?? null) ? round((float)$e['exp'], 1) : null, 'req' => $req, 'pres' => $pres];
        if (in_array($e['level'] ?? '', ['Highly Skilled', 'Skilled', 'Semi Skilled', 'Trainee'], true)) $row['level'] = $e['level'];
        if (($n = $txt($e['note'] ?? '', 300)) !== '') $row['note'] = $n;
        if (($r = (string)($e['reviewed'] ?? '')) !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $r)) $row['reviewed'] = $r;
        if ($row['name'] === '') continue;
        $emps[] = $row;
    }
    $hist = [];
    foreach (array_slice((array)($m['history'] ?? []), -36) as $h) {
        if (!preg_match('/^\d{4}-\d{2}$/', (string)($h['month'] ?? ''))) continue;
        $people = [];
        foreach ((array)($h['people'] ?? []) as $pid => $pc) if ($id($pid) !== '' && is_numeric($pc)) $people[$pid] = (int)$pc;
        $hist[] = ['month' => $h['month'], 'at' => $txt($h['at'] ?? '', 20), 'by' => $txt($h['by'] ?? '', 40), 'pct' => is_numeric($h['pct'] ?? null) ? (int)$h['pct'] : null, 'n' => (int)($h['n'] ?? 0), 'people' => $people];
    }
    $clean = ['id' => $mid, 'name' => $txt($m['name'] ?? $mid, 40), 'title' => $txt($m['title'] ?? '', 80), 'asOf' => preg_match('/^\d{4}-\d{2}$/', (string)($m['asOf'] ?? '')) ? $m['asOf'] : substr($now, 0, 7),
        'skills' => $skills, 'emps' => $emps, 'history' => $hist, 'updatedBy' => $who, 'updatedAt' => $now];
    $send(store_update('skill_matrix', function (array $d) use ($mid, $clean, $who, $now, $body) {
        $d['matrices'] = is_array($d['matrices'] ?? null) ? $d['matrices'] : [];
        $ch = sm_changes(is_array($d['matrices'][$mid] ?? null) ? $d['matrices'][$mid] : [], $clean, $mid, $who, $now);
        if ($ch) $d['changes'] = array_slice(array_merge(array_reverse($ch), is_array($d['changes'] ?? null) ? $d['changes'] : []), 0, 5000);
        $d['matrices'][$mid] = $clean;
        $log = is_array($d['log'] ?? null) ? $d['log'] : [];
        array_unshift($log, ['at' => $now, 'by' => $who, 'matrix' => $mid, 'what' => mb_substr((string)($body['what'] ?? 'saved'), 0, 200)]);
        $d['log'] = array_slice($log, 0, 300);
        return $d;
    }));
}
if ($act === 'quizbank') {
    $mid = $id($body['mid'] ?? '') ?: store_fail(400, 'matrix missing');
    $sk = $id($body['skill'] ?? '') ?: store_fail(400, 'skill missing');
    $qs = [];
    foreach (array_slice((array)($body['questions'] ?? []), 0, 60) as $i => $q) {
        $t = $txt($q['q'] ?? '', 300); if ($t === '') continue;
        $opts = array_values(array_filter(array_map(fn($o) => $txt($o, 120), array_slice((array)($q['opts'] ?? []), 0, 4)), fn($o) => $o !== ''));
        if (count($opts) < 2) continue;
        $a = (int)($q['ans'] ?? 0); if ($a < 0 || $a >= count($opts)) $a = 0;
        $row = ['id' => $id($q['id'] ?? '') ?: ($sk . 'q' . substr(md5($t . $i . microtime()), 0, 6)), 'q' => $t, 'opts' => $opts, 'ans' => $a];
        // 15-12-2026: the Hindi of the question and of its options (optional)
        if (($h = $txt($q['qHi'] ?? '', 300)) !== '') $row['qHi'] = $h;
        $oh = array_map(fn($o) => $txt($o, 120), array_slice((array)($q['optsHi'] ?? []), 0, count($opts)));
        if (array_filter($oh, fn($o) => $o !== '')) $row['optsHi'] = $oh;
        $qs[] = $row;
    }
    $send(store_update('skill_matrix', function (array $d) use ($mid, $sk, $qs, $who, $now) {
        $d['quiz'] = is_array($d['quiz'] ?? null) ? $d['quiz'] : [];
        $d['quiz'][$mid] = is_array($d['quiz'][$mid] ?? null) ? $d['quiz'][$mid] : ['bank' => []];
        $d['quiz'][$mid]['bank'][$sk] = $qs;
        $log = is_array($d['log'] ?? null) ? $d['log'] : [];
        array_unshift($log, ['at' => $now, 'by' => $who, 'matrix' => $mid, 'what' => 'quiz questions of ' . $sk . ': ' . count($qs)]);
        $d['log'] = array_slice($log, 0, 300);
        return $d;
    }));
}
if ($act === 'delete') {
    if (!$isAdmin) store_fail(403, 'Only the admin can delete a skill matrix.');
    $mid = $id($body['id'] ?? '');
    $send(store_update('skill_matrix', function (array $d) use ($mid, $who, $now) { unset($d['matrices'][$mid]); $log = $d['log'] ?? []; array_unshift($log, ['at' => $now, 'by' => $who, 'matrix' => $mid, 'what' => 'deleted']); $d['log'] = array_slice($log, 0, 300); return $d; }));
}
store_fail(400, 'Unknown action');
