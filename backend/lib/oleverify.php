<?php
/**
 * 07-12-2026: verification of the Quality entry — a second person checks that what was filled for an hour (rejection /
 * rework rows, or "No defects") is right: OK, or wrong with a note (the filler then corrects it).
 * Kept in the store ole_verify: items["<date>|<line>|<hour>"] = {date, line, hour, status, note, by, at, sig}.
 * sig = fingerprint of the quality part when it was verified: the entry changed after that → "changed" (verify again).
 */
declare(strict_types=1);

const OV_STATUS = ['ok', 'wrong'];
const OV_MAX_ITEMS = 300;

/** the quality part of an hour, as it is checked: rows (their fields in a fixed order) and "No defects" */
function ov_quality_part(array $e): array
{
    $f = ['station', 'model', 'reason', 'dept', 'qty', 'cat', 'cause', 'action', 'dismantle'];
    $rows = function ($list) use ($f) {
        $o = [];
        foreach ((array)$list as $r) { if (!is_array($r)) continue; $x = []; foreach ($f as $k) $x[$k] = isset($r[$k]) ? (string)$r[$k] : ''; if (($r['opfb'] ?? '') !== '') $x['opfb'] = (string)$r['opfb']; $o[] = $x; }   // operator feedback only when written: hours verified before 29-12-2026 stay verified
        return $o;
    };
    return ['rejects' => $rows($e['rejects'] ?? []), 'rework' => $rows($e['rework'] ?? []), 'noQ' => !empty($e['noQ'])];
}

function ov_sig(array $e): string { return substr(md5(json_encode(ov_quality_part($e), JSON_UNESCAPED_UNICODE)), 0, 16); }

/** something to verify: rows, or the hour checked as "No defects" */
function ov_has_quality(?array $e): bool
{
    if (!$e) return false;
    $q = ov_quality_part($e);
    return $q['rejects'] || $q['rework'] || $q['noQ'];
}

/** one item of action 'verify' → {date, line, hour, status: ok|wrong|clear, note}; wrong needs a note */
function ov_clean_item($it): array
{
    if (!is_array($it)) throw new InvalidArgumentException('item');
    $date = (string)($it['date'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) throw new InvalidArgumentException('date must be YYYY-MM-DD');
    $line = (int)($it['line'] ?? 0); if ($line < 1 || $line > 20) throw new InvalidArgumentException('line');
    $hour = (int)($it['hour'] ?? -1); if ($hour < 0 || $hour > 23) throw new InvalidArgumentException('hour');
    $status = (string)($it['status'] ?? '');
    if (!in_array($status, [...OV_STATUS, 'clear'], true)) throw new InvalidArgumentException('status must be ok, wrong or clear');
    $note = mb_substr(trim(strip_tags((string)($it['note'] ?? ''))), 0, 300);
    if ($status === 'wrong' && $note === '') throw new InvalidArgumentException('Write what is wrong (a note) before marking it wrong.');
    return ['date' => $date, 'line' => $line, 'hour' => $hour, 'status' => $status, 'note' => $note];
}

/** state of one hour for the screens: none (nothing to verify) | pending | ok | wrong | changed (edited after verifying) */
function ov_state(?array $v, ?array $e): string
{
    if (!ov_has_quality($e)) return 'none';
    if (!$v || !in_array($v['status'] ?? '', OV_STATUS, true)) return 'pending';
    if (($v['sig'] ?? '') !== ov_sig($e)) return 'changed';
    return $v['status'];
}
