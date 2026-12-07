<?php
/**
 * 07-12-2026: which model a scanned barcode belongs to (Quality entry → scan a piece / model search).
 * Read-only on the line database:
 *   1) the piece itself among the line's recent scans (ScanStatus.ProductBarcode / CartonBarcode) → its model, exactly;
 *   2) otherwise the model code inside the barcode (Tab_ModelMaster.ModelCode, at VStartIndex…VEndIndex or at the start —
 *      e.g. "1200751A26L003334" → code 1200751 → 70DLIM 5).
 */
declare(strict_types=1);

const BM_RECENT_SCANS = 60000;   // how far back step 1 looks (ScanId range on the clustered key: cheap)

/** a barcode worth looking up: 4–60 letters/digits and - / . _ (anything else is refused before any query) */
function bm_code_ok(string $code): bool
{
    return (bool)preg_match('/^[A-Za-z0-9][A-Za-z0-9\-\/._]{3,59}$/', $code);
}

/**
 * Step 2: the models whose code is in the barcode. $models = [['mmId','model','code','vStart','vEnd','company'], …].
 * Score 3 = the code at its VStart…VEnd place (1-based, or 0-based as some masters keep it), 2 = the barcode starts with
 * the code. The best score wins, then the longest code; several different models still equal → all of them (the user picks).
 * @return array{best: ?array, several: array}
 */
function bm_match(string $code, array $models): array
{
    $c = strtoupper(trim($code));
    $hits = [];
    foreach ($models as $m) {
        $mc = strtoupper(trim((string)($m['code'] ?? '')));
        if ($mc === '' || strlen($mc) < 3 || strlen($mc) > strlen($c)) continue;
        $score = 0;
        $vs = (int)($m['vStart'] ?? 0); $ve = (int)($m['vEnd'] ?? 0);
        if ($vs >= 0 && $ve >= $vs && $ve - $vs + 1 === strlen($mc)) {
            if (($vs >= 1 && substr($c, $vs - 1, strlen($mc)) === $mc) || substr($c, $vs, strlen($mc)) === $mc) $score = 3;
        }
        if (!$score && str_starts_with($c, $mc)) $score = 2;
        if ($score) $hits[] = $m + ['score' => $score, 'len' => strlen($mc)];
    }
    if (!$hits) return ['best' => null, 'several' => []];
    usort($hits, fn($a, $b) => [$b['score'], $b['len'], $a['model']] <=> [$a['score'], $a['len'], $b['model']]);
    $top = array_values(array_filter($hits, fn($h) => $h['score'] === $hits[0]['score'] && $h['len'] === $hits[0]['len']));
    $names = array_unique(array_map(fn($h) => strtoupper(trim((string)$h['model'])), $top));
    $clean = fn($h) => array_intersect_key($h, array_flip(['mmId', 'model', 'code', 'company']));
    return count($names) === 1 ? ['best' => $clean($top[0]), 'several' => []] : ['best' => null, 'several' => array_map($clean, array_slice($top, 0, 8))];
}
