<?php
// 17-12-2026: the Assembly plan of 18-12-2026 from the plant's sheet (as sent; Fresh only, no backlog) — CLI only.
//   php ap_1218.php          → dry run (shows what is there now and what will be saved)
//   php ap_1218.php --apply  → backup of the store's plans, then the plan of 18-12-2026 is saved (other days untouched)
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require_once __DIR__ . '/../backend/lib/store.php';
require_once __DIR__ . '/../backend/lib/clock.php';
$date = '2026-12-18';
// line, customer, segment, model code, model, backlog, fresh, plan   (the sheet's -97 backlog is kept as plan 6: backlog cannot be below 0)
$S = [
 [1,'Voltas','T1B2','1VS0040180GR5GL1','WTT80DGRG/GRSSWH5GLDE',0,409,409],
 [1,'Voltas','T1B2','1VS0040180GR5GB1','WTT80DGRG/GRSSWH5GBDE',0,200,200],
 [1,'Voltas','T7B7','1VS0040714GTBK01','WTT14UEA/BKSSDG5GTDA',0,250,250],
 [1,'Vewtron','T7B8','1VT004070VTW1401','VTW1410FTFL GTF',0,160,160],
 [1,'Voltas','T9B9','1VS0040975SS14P1','WTT75UEAS/OK4S1S1W03E',0,400,400],
 [1,'Voltas','T1B2','1VS0040180GR5GB1','WTT80DGRG/GRSSWH5GBDE',0,402,402],
 [2,'Voltas','T7B7','1VS0040712GTBK01','WTT12UEA/BKSSDG5GTDA',0,287,287],
 [2,'Godrej','T7B7','1GD0040712RIO001','WSEDGERIO120 5.0TB3DXSLGR',0,300,300],
 [2,'Midea','T2B1','1MD0040285GXKG01','MWMSA085GDX(KG) BK HGL',0,695,695],
 [2,'Cellecor','T2B1','1CE004029FGGR001','DX-9FGGR',0,400,400],
 [2,'Voltas','T2B2','1VS004WTT90KGT01','WTT90UDX/BKGR4KGTD',0,200,200],
 [3,'Samsung','T2B2','1SM0040280F4GD01','WT80F4560GD/TL',0,200,200],
 [3,'Samsung','T7B7','1SM0040710C4GG01','WT10C4260GG',0,200,200],
 [3,'Samsung','T7B8','1SM0040790C4GG01','WT90C4260GG',0,450,450],
 [3,'Samsung','T2B1','1SM0040275C3GG01','WT75C3200GG/TL',0,200,200],
 [3,'Samsung','T1B1','1SM004017032RR01','WT70C3000RR/TL',0,600,600],
 [3,'Samsung','T2B2','1SM004028040WR01','WT80C4000RR/TL',0,500,500],
 [3,'Samsung','T7B7','1SM00407115BGD01','WT11A4260GD',0,200,200],
 [4,'Kenstar','T9B9','1KS00409685HG001','KSAZ685HG-BG',0,120,120],
 [4,'Midea','T5B4','1MD0040475GXKG01','MWMSA075GDX(KG)',0,300,300],
 [4,'Midea','T4B4','1MD0040470PXKW01','MWMSA070PDX(KW) PL',0,300,300],
 [4,'Kenstar','T4B4','1KS0040467PL0001','KSAZ670PL-MW MRED',0,254,254],
 [4,'Flipkart','T5B4','1RM00405705NHW01','RMSA705NNNHMA',0,350,350],
];
$rows = array_map(fn($r) => ['line' => $r[0], 'customer' => $r[1], 'segment' => $r[2], 'code' => $r[3], 'model' => $r[4], 'backlog' => $r[5], 'fresh' => $r[6], 'plan' => $r[7]], $S);
$tot = []; foreach ($rows as $r) $tot[$r['line']] = ($tot[$r['line']] ?? 0) + $r['plan'];
$now = store_read('ole_plan', ['plans' => []]);
$old = $now['plans'][$date] ?? null;
echo "Now saved for $date: ", $old ? count($old['rows'] ?? []) . ' rows, by ' . ($old['by'] ?? '?') . ' at ' . ($old['at'] ?? '?') : 'nothing', "\n";
if ($old) foreach ((array)$old['rows'] as $r) echo "   L{$r['line']} {$r['model']} plan {$r['plan']}\n";
echo "To save: ", count($rows), " rows · plan per line ", json_encode($tot), " · all ", array_sum($tot), "\n";
if (!in_array('--apply', $argv, true)) { echo "Dry run — nothing saved.\n"; exit; }
$bk = __DIR__ . '/ole_plan_backup_' . date('Ymd_His') . '.json';
file_put_contents($bk, json_encode($now, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
store_update('ole_plan', function (array $d) use ($date, $rows) { $l = $d['plans'] ?? []; $l[$date] = ['date' => $date, 'rows' => $rows, 'by' => 'admin (plant sheet)', 'at' => ems_now()]; ksort($l); return ['plans' => $l]; }, ['plans' => []]);
$chk = store_read('ole_plan', ['plans' => []])['plans'][$date] ?? null;
echo "Saved. Backup: $bk · rows now ", count($chk['rows'] ?? []), "\n";
