<?php
/**
 * mmaster.php — revisions of the Model master (09-12-2026, plant: "model master ka revision de raha hoon — purana bhi
 * dikhe, jo revise hoga woh aaj se hoga, pichle par impact nahi; revision number, date, variance sab show ho; jinka cycle
 * 0 hai unko inactive kar do").
 *
 * A master row keeps its own history so an earlier day is counted with the cycle time it had then:
 *   hist          [{rev, from, cycle}]  from = first day of that cycle ('' = since always); the cycle of a day = the last
 *                                       entry with from <= day (a model added by a revision has no cycle before its from)
 *   active        false = inactive (no target) from inactiveFrom on; the days before keep their cycle
 *   prevCycle     the cycle before the last change · rev = the last revision that changed the row
 * The store keeps the revisions: revs [{rev, from, at, by, note, file, counts, changes:[{type, company, model, code, old, new,
 * diff, pct, fields}]}] (newest first, last 30). The line databases are never touched.
 */
declare(strict_types=1);

const MM_MAX_REVS = 30;

function mm_txt($v, int $max): string { return mb_substr(trim(preg_replace('/[\x00-\x1F\x7F<>]/u', '', (string)$v) ?? ''), 0, $max); }
function mm_key(string $company, string $model): string { return mb_strtoupper(trim($company)) . '|' . mb_strtoupper(preg_replace('/\s+/u', '', $model)); }
function mm_codekey(string $code): string { return mb_strtoupper(preg_replace('/\s+/u', '', $code)); }
function mm_num($v): ?float { if ($v === null || $v === '' || !is_numeric($v)) return null; return round((float)$v, 2); }

/** the cycle of a row on a day (null: no target that day) */
function mm_cycle_on(array $r, string $day): ?float
{
    if (($r['active'] ?? true) === false && ($day >= (string)($r['inactiveFrom'] ?? '') || empty($r['inactiveFrom']))) return null;
    $H = (array)($r['hist'] ?? []);
    if (!$H) return isset($r['cycle']) && $r['cycle'] !== null ? (float)$r['cycle'] : null;
    $c = null; $any = false;
    foreach ($H as $h) if ((string)($h['from'] ?? '') === '' || (string)$h['from'] <= $day) { $c = $h['cycle'] ?? null; $any = true; }
    return $any && $c !== null ? (float)$c : null;
}

/** the next revision number */
function mm_next_rev(array $store): int
{
    $n = 0; foreach ((array)($store['revs'] ?? []) as $r) $n = max($n, (int)($r['rev'] ?? 0));
    return $n + 1;
}

/** a change of the cycle: the history gets the new cycle from $from (the old one stays for the days before) */
function mm_hist_push(array $row, ?float $c, string $from, int $rev): array
{
    $old = isset($row['cycle']) && $row['cycle'] !== null ? (float)$row['cycle'] : null;
    $H = (array)($row['hist'] ?? []);
    if (!$H) $H = [['rev' => 0, 'from' => '', 'cycle' => $old]];
    $last = $H[count($H) - 1];
    if ((string)($last['from'] ?? '') === $from) $H[count($H) - 1] = ['rev' => $rev, 'from' => $from, 'cycle' => $c];   // the same day again
    else $H[] = ['rev' => $rev, 'from' => $from, 'cycle' => $c];
    $row['hist'] = $H; $row['rev'] = $rev; $row['revFrom'] = $from;
    return $row;
}
function mm_set_cycle(array $row, ?float $new, string $from, int $rev): array
{
    $old = isset($row['cycle']) && $row['cycle'] !== null ? (float)$row['cycle'] : null;
    $row = mm_hist_push($row, $new, $from, $rev);
    $row['prevCycle'] = $old; $row['cycle'] = $new;
    return $row;
}
/** inactive from $from: no cycle from that day (the history keeps it, so a later reactivation leaves the gap) */
function mm_set_off(array $row, string $from, int $rev): array
{
    $row = mm_hist_push($row, null, $from, $rev);
    $row['active'] = false; $row['inactiveFrom'] = $from;
    return $row;
}

/**
 * Apply a revision file to the master. $items = [{company, model, code, cycle, desc, segment, capacity, type, color}]
 * (cycle 0 / empty = inactive from $from). Rows of the master not in the file stay as they are.
 * → ['rows' => new rows, 'rev' => revision record]
 */
function mm_revise(array $store, array $items, string $from, string $by, string $note = '', string $file = '', string $now = ''): array
{
    $rows = array_values((array)($store['rows'] ?? []));
    $rev = mm_next_rev($store);
    $byCode = []; $byKey = [];
    foreach ($rows as $i => $r) {
        if (($c = mm_codekey((string)($r['code'] ?? ''))) !== '' && !isset($byCode[$c])) $byCode[$c] = $i;
        $byKey[mm_key((string)($r['company'] ?? ''), (string)($r['model'] ?? ''))] ??= $i;
    }
    $cnt = ['rows' => 0, 'matched' => 0, 'cycle' => 0, 'inactive' => 0, 'reactivated' => 0, 'details' => 0, 'new' => 0, 'same' => 0, 'skipped' => 0];
    $changes = []; $touched = [];
    foreach ($items as $n => $it) {
        $company = mm_txt($it['company'] ?? '', 120); $model = mm_txt($it['model'] ?? '', 120); $code = mm_txt($it['code'] ?? '', 60);
        if ($model === '') { $cnt['skipped']++; continue; }
        $cnt['rows']++;
        $cyc = mm_num($it['cycle'] ?? null);
        if ($cyc !== null && ($cyc < 0 || $cyc > 3600)) { $cnt['skipped']++; continue; }
        $off = $cyc === null || $cyc < 1;   // 0 / empty: inactive
        $det = ['desc' => mm_txt($it['desc'] ?? '', 200), 'segment' => mm_txt($it['segment'] ?? '', 40), 'capacity' => mm_txt($it['capacity'] ?? '', 40), 'type' => mm_txt($it['type'] ?? '', 40), 'color' => mm_txt($it['color'] ?? '', 40)];
        $i = ($code !== '' && isset($byCode[mm_codekey($code)])) ? $byCode[mm_codekey($code)] : ($byKey[mm_key($company, $model)] ?? null);
        if ($i !== null && isset($touched[$i])) { $cnt['skipped']++; continue; }   // the same model twice in the file: the first counts
        $base = ['company' => $company, 'model' => $model, 'code' => $code];
        if ($i === null) {
            $row = ['id' => 'm' . bin2hex(random_bytes(5)), 'company' => $company, 'model' => $model, 'cycle' => $off ? null : $cyc, 'lines' => [], 'note' => '',
                'code' => $code] + $det + ['hist' => $off ? [] : [['rev' => $rev, 'from' => $from, 'cycle' => $cyc]], 'active' => !$off, 'rev' => $rev, 'revFrom' => $from,
                'prevCycle' => null, 'updatedAt' => $now];
            if ($off) $row['inactiveFrom'] = $from;
            $rows[] = $row; $i = count($rows) - 1; $touched[$i] = true;
            $cnt['new']++;
            $changes[] = $base + ['type' => $off ? 'new-inactive' : 'new', 'old' => null, 'new' => $off ? 0 : $cyc, 'diff' => null, 'pct' => null];
            continue;
        }
        $touched[$i] = true; $cnt['matched']++;
        $row = $rows[$i]; $old = isset($row['cycle']) && $row['cycle'] !== null ? (float)$row['cycle'] : null;
        $wasOff = ($row['active'] ?? true) === false;
        $did = [];
        if ($off) {
            if (!$wasOff) { $row = mm_set_off($row, $from, $rev); $cnt['inactive']++; $did[] = 'inactive'; }
        } else {
            if ($wasOff) { $row['active'] = true; unset($row['inactiveFrom']); $cnt['reactivated']++; $did[] = 'reactivated'; }
            if ($old === null || abs($old - $cyc) > 0.001) { $row = mm_set_cycle($row, $cyc, $from, $rev); $cnt['cycle']++; $did[] = 'cycle'; }
            elseif ($wasOff) $row = mm_hist_push($row, $cyc, $from, $rev);   // back with the same cycle from this day
        }
        $fields = [];
        foreach ($det as $k => $v) if ($v !== '' && $v !== (string)($row[$k] ?? '')) { $row[$k] = $v; $fields[] = $k; }
        if ($code !== '' && (string)($row['code'] ?? '') === '') { $row['code'] = $code; $fields[] = 'code'; }
        if ($fields) { $cnt['details']++; if (!$did) $did[] = 'details'; }
        if (!$did) { $cnt['same']++; continue; }
        $row['updatedAt'] = $now;
        $rows[$i] = $row;
        $newC = $off ? 0 : $cyc;
        $changes[] = ['company' => (string)$row['company'], 'model' => (string)$row['model'], 'code' => (string)($row['code'] ?? ''), 'type' => implode('+', $did), 'old' => $old, 'new' => $newC,
            'diff' => $old !== null && !$off ? round($newC - $old, 2) : null, 'pct' => $old && !$off ? round(($newC - $old) / $old * 100, 1) : null] + ($fields ? ['fields' => $fields] : []);
    }
    $cnt['notInFile'] = count($rows) - count($touched);
    $r = ['rev' => $rev, 'from' => $from, 'at' => $now, 'by' => $by, 'note' => mm_txt($note, 200), 'file' => mm_txt($file, 120), 'counts' => $cnt, 'changes' => $changes];
    return ['rows' => $rows, 'rev' => $r];
}

/** the store after a revision (revisions newest first, the last MM_MAX_REVS) */
function mm_with_rev(array $store, array $rows, array $rev, string $now): array
{
    $revs = array_values((array)($store['revs'] ?? []));
    array_unshift($revs, $rev);
    return ['rows' => $rows, 'updatedAt' => $now, 'revs' => array_slice($revs, 0, MM_MAX_REVS)];
}
