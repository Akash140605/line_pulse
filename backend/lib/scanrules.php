<?php
/**
 * scanrules.php (10-12-2026, plant: "scanning wala software … design wese hi … test mode") — the scanning rules of the
 * Dixon Scan Station (Documents\DixonScanStation\src\Rules.cs + ModelRules.cs), the same checks and the same error texts
 * as the line software writes to dbo.Tab_FalseScan, for the web Scan Station page (api/scanstation.php).
 * Pure functions: no screen, no database. The page runs the same rules in JS (utils/scanRules.js); the server checks a
 * finished piece again before it is saved.
 *
 * A model: ['mmId','companyId','company','model','code','len','clen','np','nc','vs','ve','mBlocked','cBlocked','panel']
 *   len = BarcodeLength (serial), clen = CartanBarcodeLength, np = NProduct, nc = NCarton, vs/ve = VStartIndex/VEndIndex,
 *   panel = company AllowPanelScan (model label scanned first).
 * A session: ['step' => 1|2|3, 'component' => '', 'product' => '', 'productScans' => 0, 'cartons' => []]
 */
declare(strict_types=1);

const SR_ERR_COMPONENT = 'Component and Model do not match.';
const SR_ERR_PRODUCT_LENGTH = 'Wrong Length Product Barcode Scanned.';
const SR_ERR_COMPONENT_NOT_IN_PRODUCT = 'Component Code not found in Product barcode.';
const SR_ERR_MODELCODE_NOT_IN_PRODUCT = 'Model Code not found in Product barcode.';
const SR_ERR_DUPLICATE = 'Product barcode is already scanned.';
const SR_ERR_CARTON_LENGTH = 'Wrong Length Carton Barcode Scanned.';
const SR_ERR_CARTON_MATCH = 'Product and Carton Barcode does not matched.';
const SR_ERR_BLOCKED = 'Model or company is blocked.';
const SR_ERR_PRODUCT_REPEAT = 'Product label does not match the first product label.';
const SR_ERRORS = [SR_ERR_COMPONENT, SR_ERR_PRODUCT_LENGTH, SR_ERR_COMPONENT_NOT_IN_PRODUCT, SR_ERR_MODELCODE_NOT_IN_PRODUCT, SR_ERR_DUPLICATE,
    SR_ERR_CARTON_LENGTH, SR_ERR_CARTON_MATCH, SR_ERR_BLOCKED, SR_ERR_PRODUCT_REPEAT];
const SR_MAX_LEN = 200;
const SR_MAX_LABELS = 10;
const SR_TEST_ID_START = 900001;   // models / companies added in TEST: ids from here, never clashing with the line's

/** scanner text → clean barcode (control characters out, trimmed) */
function sr_clean($raw): string
{
    return trim((string)preg_replace('/[\x00-\x1F\x7F]/u', '', (string)$raw));
}

function sr_has(string $text, string $part): bool { return $part === '' || stripos($text, $part) !== false; }

/** a model row with every field in range */
function sr_model(array $m): array
{
    $i = fn($k, $d = 0) => is_numeric($m[$k] ?? null) ? (int)$m[$k] : $d;
    return [
        'mmId' => $i('mmId'), 'companyId' => $i('companyId'), 'company' => trim((string)($m['company'] ?? '')),
        'model' => trim((string)($m['model'] ?? '')), 'code' => trim((string)($m['code'] ?? '')),
        'len' => $i('len'), 'clen' => $i('clen'), 'np' => max(1, $i('np', 1)), 'nc' => max(1, $i('nc', 1)),
        'vs' => $i('vs'), 've' => $i('ve'), 'mBlocked' => !empty($m['mBlocked']), 'cBlocked' => !empty($m['cBlocked']),
        'panel' => !array_key_exists('panel', $m) || !empty($m['panel']),
    ];
}

function sr_session(array $m): array { return ['step' => $m['panel'] ? 1 : 2, 'component' => '', 'product' => '', 'productScans' => 0, 'cartons' => []]; }

/** model code at its fixed place when vs/ve are set, otherwise anywhere */
function sr_code_in_product(array $m, string $p): bool
{
    $code = $m['code'];
    if ($code === '') return true;
    if ($m['vs'] > 0 && $m['ve'] >= $m['vs']) {
        $start = $m['vs'] - 1; $len = $m['ve'] - $m['vs'] + 1;
        if ($start + $len > strlen($p)) return false;
        return strcasecmp(substr($p, $start, $len), $code) === 0;
    }
    return sr_has($p, $code);
}

/** the carton belongs to the serial: one is the start of the other */
function sr_carton_matches(string $p, string $c): bool
{
    if ($p === '' || $c === '') return false;
    return stripos($p, $c) === 0 || stripos($c, $p) === 0;
}

/**
 * One scan for the session's step. $isDup(product) says whether the serial was packed before.
 * → ['ok', 'error' (Tab_FalseScan text or null), 'message', 'complete', 'scanned', 'session' (moved on when ok)]
 */
function sr_scan(array $m, array $s, $raw, ?callable $isDup = null): array
{
    $code = sr_clean($raw);
    $fail = fn(?string $err, string $msg) => ['ok' => false, 'error' => $err, 'message' => $msg, 'complete' => false, 'scanned' => $code, 'session' => $s];
    $pass = fn(array $s, string $msg, bool $done = false) => ['ok' => true, 'error' => null, 'message' => $msg, 'complete' => $done, 'scanned' => $code, 'session' => $s];   // the session as moved on
    if ($code === '') return $fail(null, 'Empty scan.');
    if ($m['mBlocked'] || $m['cBlocked']) return $fail(SR_ERR_BLOCKED, 'This model or its company is blocked in the master. Ask the supervisor.');

    if ($s['step'] === 1) {
        if (!sr_has($code, $m['code']) || ($m['len'] > 0 && strlen($code) >= $m['len']))
            return $fail(SR_ERR_COMPONENT, 'Wrong model label. Expected model code ' . $m['code'] . '.');
        $s['component'] = $code; $s['step'] = 2;
        return $pass($s, 'Model OK. Scan the serial number (product barcode).');
    }
    if ($s['step'] === 2) {
        if ($s['productScans'] > 0) {
            if (strcasecmp($code, $s['product']) !== 0)
                return $fail(SR_ERR_PRODUCT_REPEAT, 'This label is not the same piece. Scan product label ' . ($s['productScans'] + 1) . ' of ' . $m['np'] . ' again.');
        } else {
            if ($m['len'] > 0 && strlen($code) !== $m['len'])
                return $fail(SR_ERR_PRODUCT_LENGTH, 'Serial number must have ' . $m['len'] . ' characters, scanned ' . strlen($code) . '.');
            if ($m['panel']) {
                $comp = $s['component'] !== '' ? $s['component'] : $m['code'];
                if (!sr_has($code, $comp)) return $fail(SR_ERR_COMPONENT_NOT_IN_PRODUCT, 'Serial number does not contain the model code ' . $m['code'] . '.');
            } elseif (!sr_code_in_product($m, $code)) {
                return $fail(SR_ERR_MODELCODE_NOT_IN_PRODUCT, 'Serial number does not contain the model code ' . $m['code'] . '.');
            }
            if ($isDup && $isDup($code)) return $fail(SR_ERR_DUPLICATE, 'This serial number is already packed.');
            $s['product'] = $code;
        }
        $s['productScans']++;
        if ($s['productScans'] < max(1, $m['np'])) return $pass($s, 'Product label ' . $s['productScans'] . ' of ' . $m['np'] . ' OK. Scan the next product label.');
        $s['step'] = 3;
        return $pass($s, 'Serial number OK. Scan the carton barcode.');
    }
    if ($m['clen'] > 0 && strlen($code) !== $m['clen'])
        return $fail(SR_ERR_CARTON_LENGTH, 'Carton barcode must have ' . $m['clen'] . ' characters, scanned ' . strlen($code) . '.');
    if (!sr_carton_matches($s['product'], $code)) return $fail(SR_ERR_CARTON_MATCH, 'Carton does not belong to this serial number.');
    $s['cartons'][] = $code;
    if (count($s['cartons']) < max(1, $m['nc'])) return $pass($s, 'Carton label ' . count($s['cartons']) . ' of ' . $m['nc'] . ' OK. Scan the next carton label.');
    return $pass($s, 'Piece OK — saved.', true);
}

/**
 * A whole piece checked again on the server before it is saved: the labels in the order they were scanned.
 * → [ok, error message, session at the end]
 */
function sr_check_piece(array $m, string $component, string $product, array $cartons, ?callable $isDup): array
{
    $s = sr_session($m);
    $labels = [];
    if ($m['panel']) $labels[] = $component;
    for ($i = 0; $i < max(1, $m['np']); $i++) $labels[] = $product;
    foreach (array_values($cartons) as $c) $labels[] = (string)$c;
    $last = null;
    foreach ($labels as $l) {
        $r = sr_scan($m, $s, $l, $isDup);
        if (!$r['ok']) return [false, $r['message'], $r['error']];
        $s = $r['session']; $last = $r;
    }
    return ($last && $last['complete']) ? [true, '', null] : [false, 'The piece is not complete (' . count($cartons) . ' of ' . $m['nc'] . ' carton labels).', null];
}

/** the rules of a model in plain words (as the station shows them) */
function sr_describe(array $m): array
{
    $o = [];
    if ($m['mBlocked'] || $m['cBlocked']) $o[] = 'BLOCKED — this model cannot be scanned (' . ($m['cBlocked'] ? 'company' : 'model') . ' blocked in the master).';
    $code = $m['code'];
    $serialLen = $m['len'] > 0 ? 'exactly ' . $m['len'] . ' characters' : 'any length';
    $cartonLen = $m['clen'] > 0 ? 'exactly ' . $m['clen'] . ' characters' : 'any length';
    $o[] = $m['panel'] ? '1. Model label: must contain the code ' . $code . ($m['len'] > 0 ? ' and be shorter than ' . $m['len'] . ' characters' : '') . '.'
        : '1. Model label: not scanned (company setting) — scanning starts at the serial number.';
    $where = $m['panel'] ? 'must contain the scanned model label'
        : ($m['vs'] > 0 && $m['ve'] >= $m['vs'] ? 'must have the code ' . $code . ' at characters ' . $m['vs'] . '–' . $m['ve'] : 'must contain the code ' . $code);
    $o[] = '2. Serial number: ' . $serialLen . ', ' . $where . ', and must not be packed before.';
    if ($m['np'] > 1) $o[] = '   The serial label is scanned ' . $m['np'] . ' times; all scans must be the same serial number.';
    $o[] = '3. Carton: ' . $cartonLen . '; must be the serial number or its start (for example the serial without its last check letter).';
    if ($m['nc'] > 1) $o[] = '   ' . $m['nc'] . ' carton labels per piece, each checked the same way.';
    $o[] = 'After the last carton label the piece is saved. A wrong label is rejected and recorded; the operator scans the right label again.';
    return $o;
}

/** checks before a TEST model is saved → ['errors' => [], 'warnings' => []]; $others = the line's models */
function sr_validate(array $m, array $others): array
{
    $e = []; $w = [];
    $name = $m['model']; $code = $m['code'];
    if ($m['companyId'] <= 0) $e[] = 'Select a company.';
    if ($name === '') $e[] = 'Enter the model name.'; elseif (mb_strlen($name) > 200) $e[] = 'Model name can have at most 200 characters.';
    if ($code === '') $e[] = 'Enter the model code (the part of the serial number that identifies this model).'; elseif (mb_strlen($code) > 100) $e[] = 'Model code can have at most 100 characters.';
    if ($m['len'] < 0 || $m['len'] > SR_MAX_LEN) $e[] = 'Serial number length must be 0 (any) to ' . SR_MAX_LEN . '.';
    if ($m['clen'] < 0 || $m['clen'] > SR_MAX_LEN) $e[] = 'Carton barcode length must be 0 (any) to ' . SR_MAX_LEN . '.';
    if ($m['np'] < 1 || $m['np'] > SR_MAX_LABELS) $e[] = 'Serial labels per piece must be 1 to ' . SR_MAX_LABELS . '.';
    if ($m['nc'] < 1 || $m['nc'] > SR_MAX_LABELS) $e[] = 'Carton labels per piece must be 1 to ' . SR_MAX_LABELS . '.';
    if ($code !== '' && $m['len'] > 0 && strlen($code) >= $m['len']) $e[] = 'Model code (' . strlen($code) . ' characters) must be shorter than the serial number (' . $m['len'] . ').';
    if ($m['clen'] > 0 && $m['len'] > 0 && abs($m['clen'] - $m['len']) > 3) $w[] = 'Carton length ' . $m['clen'] . ' is far from the serial length ' . $m['len'] . '. The carton must be the serial number or its start.';
    if ($m['vs'] > 0 || $m['ve'] > 0) {
        if ($m['vs'] <= 0 || $m['ve'] <= 0 || $m['ve'] < $m['vs']) $e[] = "Code position: 'from' and 'to' must both be set, and 'to' must not be before 'from'.";
        else {
            if ($code !== '' && $m['ve'] - $m['vs'] + 1 !== strlen($code)) $e[] = 'Code position ' . $m['vs'] . '–' . $m['ve'] . ' is ' . ($m['ve'] - $m['vs'] + 1) . ' characters, but the model code has ' . strlen($code) . '.';
            if ($m['len'] > 0 && $m['ve'] > $m['len']) $e[] = 'Code position ends at ' . $m['ve'] . ', after the end of the serial number (' . $m['len'] . ').';
        }
    }
    foreach ($others as $o) {
        if ((int)$o['mmId'] === $m['mmId']) continue;
        if ($name !== '' && strcasecmp(trim((string)$o['model']), $name) === 0 && (int)$o['companyId'] === $m['companyId'])
            $e[] = 'Model ' . $name . ' already exists for this company (MMId ' . $o['mmId'] . '). Edit that model instead.';
        elseif ($code !== '' && strcasecmp(trim((string)$o['code']), $code) === 0)
            $w[] = 'Model code ' . $code . ' is also used by ' . $o['model'] . ' (MMId ' . $o['mmId'] . ').';
    }
    if ($m['len'] === 0) $w[] = 'Serial length 0: serial numbers of any length are accepted.';
    if ($m['clen'] === 0) $w[] = 'Carton length 0: cartons of any length are accepted.';
    return ['errors' => $e, 'warnings' => $w];
}
