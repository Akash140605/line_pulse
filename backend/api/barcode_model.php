<?php
/**
 * GET /api/barcode_model.php?line=N&code=<scanned barcode>
 * 07-12-2026: the model (and company) of a scanned barcode — Quality entry → model search / "Scan piece".
 * Read-only on the line database (SELECT only). See lib/barcodemodel.php.
 * → { ok, code, found: 'scan'|'code'|null, model, mmId, company, modelCode, kind?, at?, several: [...] }
 */
require_once __DIR__ . '/../lib/auth.php';
auth_guard();
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../lib/barcodemodel.php';

json_headers();
$code = trim((string)($_GET['code'] ?? ''));
if (!bm_code_ok($code)) { http_response_code(400); echo json_encode(['ok' => false, 'error' => 'Not a barcode (4–60 letters / digits)']); exit; }

try {
    $pdo = get_db();
    $out = ['ok' => true, 'code' => $code, 'found' => null, 'model' => null, 'mmId' => null, 'company' => null, 'modelCode' => null, 'several' => []];

    // 1) the piece itself among the recent scans of this line
    $max = (int)$pdo->query("SELECT ISNULL(MAX(ScanId), 0) FROM dbo.ScanStatus")->fetchColumn();
    $st = $pdo->prepare("SELECT TOP 1 s.MMId, CONVERT(char(19), s.ScanDate, 120) AS At, m.Model, m.ModelCode, c.CompanyTitle,
                                CASE WHEN s.ProductBarcode = :c1 THEN 'product' ELSE 'carton' END AS Kind
                         FROM dbo.ScanStatus s
                         LEFT JOIN dbo.Tab_ModelMaster m ON m.MMId = s.MMId
                         LEFT JOIN dbo.Tab_CompanyMaster c ON c.CompanyId = m.CompanyId
                         WHERE s.ScanId > :from AND (s.ProductBarcode = :c2 OR s.CartonBarcode = :c3)
                         ORDER BY s.ScanId DESC");
    $st->execute([':c1' => $code, ':c2' => $code, ':c3' => $code, ':from' => max(0, $max - BM_RECENT_SCANS)]);
    if ($r = $st->fetch(PDO::FETCH_ASSOC)) {
        $t = fn($v) => $v === null ? null : trim((string)$v);
        $out = array_merge($out, ['found' => 'scan', 'model' => $t($r['Model']), 'mmId' => (int)$r['MMId'], 'company' => $t($r['CompanyTitle']),
            'modelCode' => $t($r['ModelCode']), 'kind' => $r['Kind'], 'at' => $r['At']]);
        echo json_encode($out); exit;
    }

    // 2) the model code inside the barcode
    $models = [];
    foreach ($pdo->query("SELECT m.MMId, m.Model, m.ModelCode, m.VStartIndex, m.VEndIndex, c.CompanyTitle
                          FROM dbo.Tab_ModelMaster m LEFT JOIN dbo.Tab_CompanyMaster c ON c.CompanyId = m.CompanyId
                          WHERE ISNULL(m.BlockStatus, 0) = 0") as $r) {
        $models[] = ['mmId' => (int)$r['MMId'], 'model' => trim((string)$r['Model']), 'code' => trim((string)$r['ModelCode']),
            'vStart' => (int)$r['VStartIndex'], 'vEnd' => (int)$r['VEndIndex'], 'company' => trim((string)$r['CompanyTitle'])];
    }
    $m = bm_match($code, $models);
    if ($m['best']) $out = array_merge($out, ['found' => 'code', 'model' => $m['best']['model'], 'mmId' => $m['best']['mmId'], 'company' => $m['best']['company'], 'modelCode' => $m['best']['code']]);
    $out['several'] = $m['several'];
    echo json_encode($out);
} catch (Throwable $e) {
    http_response_code(503);
    echo json_encode(['ok' => false, 'error' => 'Line database not answering — pick the model from the list']);
}
