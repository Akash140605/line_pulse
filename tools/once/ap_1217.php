<?php
// 17-12-2026: the Assembly plan of 17-12-2026 from the plant's sheet (as sent) — CLI only.
//   php ap_1217.php          → dry run (shows what is there now and what will be saved)
//   php ap_1217.php --apply  → backup of the store's plans, then the plan of 17-12-2026 is saved (other days untouched)
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require_once __DIR__ . '/../backend/lib/store.php';
require_once __DIR__ . '/../backend/lib/clock.php';
$date = '2026-12-17';
// line, customer, segment, model code, model, backlog, fresh, plan   (the sheet's -97 backlog is kept as plan 6: backlog cannot be below 0)
$S = [
 [1,'Voltas','T9B9','1VS0040975SS14P1','WTT75UEAS/OK4S1S1W03E',105,200,305],
 [1,'Voltas','T1B2','1VS0040180BL5GL1','WTT80DBLG/BLSSWH5GLDE',9,500,509],
 [1,'Voltas','T7B7','1VS0040714GTBK01','WTT14UEA/BKSSDG5GTDA',11,350,361],
 [1,'Godrej','T7B7','1GD0040714RIO001','WSEDGERIO140 5.0TB3DXSLGR',0,100,100],
 [1,'Midea','T7B8','1MD0040712GXKG01','MWMSA120GDX(KG) BK HGL',0,302,302],
 [1,'Kenstar','T7B8','1KS00407614PL001','KSAZ6140PL-BG',0,200,200],
 [1,'T-Series','T7B7','1TS004071401DPX1','HULK-141DPX',0,172,172],
 [2,'Voltas','T2B2','1VS004WTT90KGT01','WTT90UDX/BKGR4KGTD',230,0,230],
 [2,'Midea','T2B1','1MD0040285GXKG01','MWMSA085GDX(KG) BK HGL',0,552,552],
 [2,'Voltas','T1B2','1VS0040180GR5GB1','WTT80DGRG/GRSSWH5GBDE',0,200,200],
 [2,'Godrej','T7B7','1GD0040712RIO001','WSEDGERIO120 5.0TB3DXSLGR',13,0,13],
 [2,'Godrej','T7B8','1GD0040710RIO001','WSEDGERIO100 5.0TB3DXSLGR',0,300,300],
 [2,'Voltas','T7B7','1VS0040712PTBK01','WTT12UEA/BKSSDG4PTDA',0,252,252],
 [2,'Flipkart','T2B2','1RM004021005NH01','RMSA1005NNNHS',0,500,500],
 [3,'Samsung','T2B1','1SM0040275WINR01','WT75B3200RR/TL',137,0,137],
 [3,'Samsung','T7B7','1SM0040710C4GG01','WT10C4260GG',0,550,550],
 [3,'Samsung','T1B1','1SM004017030VO01','WT70M3000UU/TL',0,448,448],
 [3,'Samsung','T1B1','1SM004017032LL01','WT70C3200LL/TL',0,488,488],
 [3,'Samsung','T2B1','1SM0040275WINR01','WT75B3200RR/TL',25,50,75],
 [3,'Samsung','T2B1','1SM0040275C3GG01','WT75C3200GG/TL',0,103,6],
 [3,'Samsung','T2B2','1SM004028040WR01','WT80C4000RR/TL',0,300,300],
 [3,'Samsung','T1B1','1SM004017032RR01','WT70C3000RR/TL',0,200,200],
 [3,'Samsung','T2B2','1SM0040280F4GD01','WT80F4560GD/TL',2,200,202],
 [4,'Midea','T5B4','1MD0040475GXKG01','MWMSA075GDX(KG)',38,0,38],
 [4,'Cellecor','T5B4','1CE004058HIGBK01','DX-8iHGBK GL',300,200,500],
 [4,'Godrej','T5B4','1GD0047500WHBK01','UNO75 5.0 TB2 WHBK',0,32,32],
 [4,'Kenstar','T5B4','1KS00405675HG001','KSAZ675HG-LW',0,195,195],
 [4,'Midea','T5B4','1MD0040475GXKG01','MWMSA075GDX(KG)',0,350,350],
 [4,'Godrej','T4B4','1GD00470GPGR0001','UNO70 5.0 SB2 GPGR',0,39,39],
 [4,'Midea','T5B4','1MD0040475PXMW01','MWMSA075PDX(MW) MR PL',28,0,28],
 [4,'Midea','T4B4','1MD0040470PXKW01','MWMSA070PDX(KW) PL',0,250,250],
 [4,'Kenstar','T9B9','1KS00409685HG001','KSAZ685HG-BG',0,400,400],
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
