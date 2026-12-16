/**
 * 14-12-2026: the plant's Process audit check sheet (Doc No. DIX/WM/QAD/05, Rev. 03/18.05.2026) — every check point:
 * id (stable: the row of the plant's sheet), sno, resp, stage, param, spec, method; extra = the extra check points (5S).
 */
export const FPA_DOC = { title: 'PROCESS AUDIT REPORT', company: 'DIXON TECHNOLOGIES (I) LTD.', doc: 'Doc No. - DIX/WM/QAD/05', rev: 'Rev. No./Date - 03/18.05.2026', issue: 'Issue date:- 1.5.2023' };

export const FPA_SLOTS = [
  { k: 's1', label: '9 am to 11 am', from: 9, to: 11 },
  { k: 's2', label: '11 am to 1 pm', from: 11, to: 13 },
  { k: 's3', label: '1 pm to 3 pm', from: 13, to: 15 },
  { k: 's4', label: '3 pm to 5 pm', from: 15, to: 17 },
  { k: 's5', label: '5 pm to 9 pm', from: 17, to: 21 },
];

/** 16-12-2026 (plant: "jo red hai woh mandatory full hona chahiye"): the red rows of the plant's sheet (Process audit Common May-26) —
 * mandatory: OK / NG / NA and, for OK / NG, the value written. The server (api/fpa_audit.php FPA_MUST) refuses a round without them. */
export const FPA_MUST = new Set(['p13', 'p21', 'p22', 'p23', 'p25', 'p28', 'p29', 'p30', 'p33', 'p34', 'p35', 'p41', 'p43', 'p49', 'p50', 'p51', 'p57', 'p64', 'p66']);
/** the mandatory points of a round's marks not filled yet */
export const mustMissing = (marks) => [...FPA_MUST].filter((id) => { const m = marks?.[id] || {}; return !m.r || (m.r !== 'NA' && !String(m.v || '').trim()); });

export const FPA_POINTS = [
  {id:  "p6", sno:  1, resp:  "Opr.", stage:  "TUB ASSEMBLY", param:  "INSPECTION OF Outer TUB & Inner TUB", spec:  "NO DENT ,SCRATCH,SHORT MOLDING & ANY MOLDING DEFECT", method:  "Visual", extra:  false},
  {id:  "p7", sno:  1, resp:  "Opr.", stage:  "TUB ASSEMBLY", param:  "INSPECTION OF Outer TUB & Inner TUB", spec:  "CHECK INNER OVERFLOW PIPE ,NO MISSING ALLOWED", method:  "Visual", extra:  false},
  {id:  "p8", sno:  1, resp:  "Opr.", stage:  "TUB ASSEMBLY", param:  "INSPECTION OF Outer TUB & Inner TUB", spec:  "CHECK FILTER PLATE LOCKING & SCREW", method:  "Visual", extra:  false},
  {id:  "p9", sno:  1, resp:  "Opr.", stage:  "TUB ASSEMBLY", param:  "INSPECTION OF Outer TUB & Inner TUB", spec:  "CHECK GLUE APPLICATION TUB & DRAIN ASSY", method:  "Visual", extra:  false},
  {id:  "p10", sno:  1, resp:  "Opr.", stage:  "TUB ASSEMBLY", param:  "INSPECTION OF Outer TUB & Inner TUB", spec:  "CHECK OUTER TUB & IT'S PRINTING", method:  "Visual", extra:  false},
  {id:  "p11", sno:  1, resp:  "Opr.", stage:  "TUB ASSEMBLY", param:  "INSPECTION OF Outer TUB & Inner TUB", spec:  "NO FLASH SHOULD BE THERE IN GEAR CASE ID & SEAL BELLOW ID ON TUB", method:  "Visual", extra:  false},
  {id:  "p12", sno:  2, resp:  "Opr.", stage:  "GEAR BOX ASSY", param:  "VISUAL INSPECTION", spec:  "GEAR BOX SEAL CHECK / NO BRAKAGE", method:  "Visual", extra:  false},
  {id:  "p13", sno:  2, resp:  "Opr.", stage:  "GEAR BOX ASSY", param:  "SCREW TIGHT", spec:  "15 ± 5 Kgf / Cm", method:  "Torque meter", extra:  false},
  {id:  "p14", sno:  3, resp:  "Opr.", stage:  "DRAIN VALVE ASSY", param:  "CHECK VISUAL INSPECTION OF DRAIN VALVE", spec:  "NO FLASH & HOLE (RUBBER BUSHING, 2WAY, 3WAY PIPE)", method:  "Visual", extra:  false},
  {id:  "p15", sno:  3, resp:  "Opr.", stage:  "DRAIN VALVE ASSY", param:  "GLUE APLLICATION", spec:  "GLUE APPLICATION SHOULD BE UNIFORM", method:  "Visual", extra:  false},
  {id:  "p16", sno:  3, resp:  "Opr.", stage:  "DRAIN VALVE ASSY", param:  "CHECK OVERFLOW PIPE", spec:  "NO BEND & ANABOND APPLICATION", method:  "Visual", extra:  false},
  {id:  "p17", sno:  4, resp:  "Opr.", stage:  "SEAL BELLOW ASSY", param:  "CHECK LOCK FITMENT", spec:  "PROPER FIT & RUBBER SHOULD NOT BEND", method:  "Visual", extra:  false},
  {id:  "p18", sno:  4, resp:  "Opr.", stage:  "SEAL BELLOW ASSY", param:  "CHECK GLUE APPLIACTION", spec:  "GLUE APPLICATION SHOULD BE UNIFORM", method:  "Visual", extra:  false},
  {id:  "p19", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "CHECK VISUAL INSPECTION OF BASE & OTHER PART", spec:  "FLASHES, NO DENT , SCRATCHES,COLOR MISMATCH, SHORT MOULDING , BLACK SPOT, BROKEN , CUT MARK.etc.", method:  "Visual", extra:  false},
  {id:  "p20", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "CHECK WASH MOTOR & SPIN MOTOR AS PER BOM", spec:  "SPECIFICITION AS PER BOM, NO ABNORMAL NOISE, SHAFT PLAY NOT BE MORE THEN .02 MM", method:  "Visual", extra:  false},
  {id:  "p21", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "CHECK CAPACITOR CAPACITY", spec:  "", method:  "Visual", extra:  false},
  {id:  "p22", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "CHECK POWER CORD", spec:  "AS PER SPECIFICITION :- 250 VOLT / 6 AMP/", method:  "Scale", extra:  false},
  {id:  "p23", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "NUT OF THE JOINT SHAFT SLEEVE SHOULD BE TIGHTENED PROPERLY AND USE OF LOCTITE", spec:  "TORQUE: 70 ± 5 ----- kgf-cm USE OF LOCTITE", method:  "Torque meter", extra:  false},
  {id:  "p24", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "JOINT SHAFT TO SPIN MOTOR INSULATION", spec:  "NO CONTINUITY", method:  "Continuity gauge", extra:  false},
  {id:  "p25", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "CHECK BASE & OUTER TUB FITMENT", spec:  "GAP SHOULD NOT MORE THAN 2mm", method:  "Vernier", extra:  false},
  {id:  "p26", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "CHECK OUTER TUB & INNER TUB FITMENT", spec:  "FITMENT SHOULD BE PROPER", method:  "Visual", extra:  false},
  {id:  "p27", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "CHECK INNER TUB THERMOCOLE FITMENT", spec:  "IT SHOULD BE PROPER FIT & NO MISSING ALLOWED", method:  "Visual", extra:  false},
  {id:  "p28", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "WASH MOTOR MAKE & SPEC", spec:  "", method:  "Visual", extra:  false},
  {id:  "p29", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "SPIN MOTOR MAKE & SPEC", spec:  "", method:  "Visual", extra:  false},
  {id:  "p30", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "V-BELT MAKE & SPEC", spec:  "EASTDRAGON / VEEGRIP / VEE HOLD", method:  "Visual", extra:  false},
  {id:  "p31", sno:  5, resp:  "Opr.", stage:  "BASE ASSEMBLY", param:  "BRAKE PLATE V-LOCK", spec:  "FITMENT SHOULD BE PROPER", method:  "Visual", extra:  false},
  {id:  "p32", sno:  6, resp:  "Opr.", stage:  "CONTROL PANEL ASSY.", param:  "CHECK VISUAL INSPECTION OF TIMER SUB PARTS", spec:  "CHECK SPECIFICATION & MFD STICKER NO WIRE CUT, MISS , BROKEN, HOLE OPEN,", method:  "Visual", extra:  false},
  {id:  "p33", sno:  6, resp:  "Opr.", stage:  "CONTROL PANEL ASSY.", param:  "WASH TIMER", spec:  "", method:  "Visual", extra:  false},
  {id:  "p34", sno:  6, resp:  "Opr.", stage:  "CONTROL PANEL ASSY.", param:  "SPIN TIMER", spec:  "", method:  "Visual", extra:  false},
  {id:  "p35", sno:  6, resp:  "Opr.", stage:  "CONTROL PANEL ASSY.", param:  "PROGRAM SELECTOR", spec:  "", method:  "Visual", extra:  false},
  {id:  "p36", sno:  6, resp:  "Opr.", stage:  "CONTROL PANEL ASSY.", param:  "CHECK VISUAL INSPECTION OF TIMER KNOB", spec:  "NO CRACK, BLACK SPOT ,FLOW MARKS & LOW GLOSS", method:  "Visual", extra:  false},
  {id:  "p37", sno:  6, resp:  "Opr.", stage:  "CONTROL PANEL ASSY.", param:  "VISUAL INSPECTION", spec:  "NO PRINTING ERROR , MOULDING ISSUES, LOCK BROKEN", method:  "Visual", extra:  false},
  {id:  "p38", sno:  6, resp:  "Opr.", stage:  "CONTROL PANEL ASSY.", param:  "WASH INLET PIPE", spec:  "NO MISSING ALLOWED & ANABOND APPLICATION SHOULD PROPER", method:  "Visual", extra:  false},
  {id:  "p39", sno:  6, resp:  "Opr.", stage:  "CONTROL PANEL ASSY.", param:  "DECO FITMENT", spec:  "LOCK SHOULD BE PROPELY FITTED", method:  "Visual", extra:  false},
  {id:  "p40", sno:  7, resp:  "Opr.", stage:  "SPIN TUB FIXING", param:  "CHECK VISUAL INSPECTION OF SPIN TUB", spec:  "ALL HOLES SHOULD BE OPEN WITH NO FLASHES, NO DENT , SCRATCHES, SHORT MOULDING , BLACK SPOT", method:  "Visual", extra:  false},
  {id:  "p41", sno:  7, resp:  "Opr.", stage:  "SPIN TUB FIXING", param:  "CHECK FITMENT", spec:  "CHECK C.TABLE TO SPIN TUB GAP (NOT BE LESS THEN 4MM)", method:  "Venier", extra:  false},
  {id:  "p42", sno:  7, resp:  "Opr.", stage:  "SPIN TUB FIXING", param:  "CHECK SHAFT ALLIGNMENT", spec:  "NO TILT", method:  "Visual", extra:  false},
  {id:  "p43", sno:  8, resp:  "Opr.", stage:  "PULSATOR ASSY", param:  "CHECK PULSATOR GAP/FILER GAGE", spec:  "0.5 MM TO 3.5 MM MAX", method:  "Filler Gauge", extra:  false},
  {id:  "p44", sno:  8, resp:  "Opr.", stage:  "PULSATOR ASSY", param:  "VISUAL INSPECTION", spec:  "WARPAGE , SCREW PROPER TIGHT", method:  "Visual", extra:  false},
  {id:  "p45", sno:  9, resp:  "Opr.", stage:  "WIRE CRIMPING", param:  "CHECK CRIMPING CAP DETACHING FORCE (PUSH PULL GAUGE )", spec:  "CRIMPING CAP DETACHING FORCE NOT BE LESS THEN 5 KGF/CM", method:  "Push-Pull Gauge", extra:  false},
  {id:  "p46", sno:  10, resp:  "Opr.", stage:  "WATER FILLING", param:  "WATER FILLING", spec:  "NOT BE LESS THEN MID LEVEL", method:  "Visual", extra:  false},
  {id:  "p47", sno:  11, resp:  "Opr.", stage:  "SAFETY TESTING (PRE LQC)", param:  "CALIBRATE ALL SAFETY TESTING INSTRUMENT", spec:  "NO ERROR", method:  "Visual", extra:  false},
  {id:  "p48", sno:  11, resp:  "Opr.", stage:  "SAFETY TESTING (PRE LQC)", param:  "HIGH VOLTAGE (1250 V) FOR 1 SECOND OR AS PER IS 302 -2-7 (If customer not given)", spec:  "NO FAILURE", method:  "Visual", extra:  false},
  {id:  "p49", sno:  11, resp:  "Opr.", stage:  "SAFETY TESTING (PRE LQC)", param:  "INSULATION RESISTANCE AT 500V DC", spec:  ">100 M OHM", method:  "Visual", extra:  false},
  {id:  "p50", sno:  11, resp:  "Opr.", stage:  "SAFETY TESTING (PRE LQC)", param:  "GROUNDING EFFICIENT", spec:  "< 100 mOhms", method:  "Visual", extra:  false},
  {id:  "p51", sno:  11, resp:  "Opr.", stage:  "SAFETY TESTING (PRE LQC)", param:  "CURRENT LEAKAGE", spec:  "<3.5 mAmp", method:  "Visual", extra:  false},
  {id:  "p52", sno:  12, resp:  "Opr.", stage:  "LEAKAGE TESTING", param:  "CHECK VISUALLY (WITH THE HELP OF TABLE LAMP)", spec:  "NO ANY PART LEAKAGE", method:  "Visual", extra:  false},
  {id:  "p53", sno:  12, resp:  "Opr.", stage:  "LEAKAGE TESTING", param:  "VISUAL INSPECTION", spec:  "NO DENT & SCRATCH", method:  "Visual", extra:  false},
  {id:  "p54", sno:  13, resp:  "Opr.", stage:  "RUN TEST (LQC)", param:  "LOW VOLTAGE START AT 160V", spec:  "SMOOTH STARTING AND NO ABNORMAL NOISE", method:  "Visual", extra:  false},
  {id:  "p55", sno:  13, resp:  "Opr.", stage:  "RUN TEST (LQC)", param:  "FUNCTIONAL TESTING (RATED VOLTAGE)", spec:  "M/C WORK AS PER SPECIFICITION (SPEC GIVEN IN STAGE W.I. ) / NO AB NORMALTY", method:  "Visual", extra:  false},
  {id:  "p56", sno:  13, resp:  "Opr.", stage:  "RUN TEST (LQC)", param:  "CHECK SPIN TUB UNBALANCE TEST", spec:  "NO HITTING AT 160 gm WEIGHT", method:  "Visual", extra:  false},
  {id:  "p57", sno:  13, resp:  "Opr.", stage:  "RUN TEST (LQC)", param:  "ANGLE TEST", spec:  "ON-OFF ANGLE TEST 10-70 mm", method:  "Jig", extra:  false},
  {id:  "p58", sno:  13, resp:  "Opr.", stage:  "RUN TEST (LQC)", param:  "VISUAL INSPECTION", spec:  "NO SCRATCH, DENT, FLASH, COLOR MISMATCH PRINTING ERROR, LOOSE SCREWS AND PART", method:  "Visual", extra:  false},
  {id:  "p59", sno:  14, resp:  "Opr.", stage:  "FQC", param:  "CHECK NOISE", spec:  "CHECK IF ANY ABNORMAL NOISE", method:  "Visual", extra:  false},
  {id:  "p60", sno:  14, resp:  "Opr.", stage:  "FQC", param:  "VISUAL INSPECTION", spec:  "STICKER & TAPE WRONG LOCATION OR BUBBLS ARE NOT ALLOWED", method:  "Visual", extra:  false},
  {id:  "p61", sno:  14, resp:  "Opr.", stage:  "FQC", param:  "WATER DEFUSE", spec:  "NO RESIDUAL WATER IN DRAIN PIPE", method:  "Visual", extra:  false},
  {id:  "p62", sno:  14, resp:  "Opr.", stage:  "FQC", param:  "ACESSORIES", spec:  "PRESENCE", method:  "Visual", extra:  false},
  {id:  "p63", sno:  15, resp:  "Opr.", stage:  "PACKING", param:  "VISUAL INSPECTION ( THERMOCOL / PACKING BOX )", spec:  "LOOSE FITMENT, BREAKAGES, PRINTING ERROR NOT ALLOW", method:  "Visual", extra:  false},
  {id:  "p64", sno:  15, resp:  "Opr.", stage:  "PACKING", param:  "Strapping Strength", spec:  "Straping strength 90±5 at 10 Kgf", method:  "Push-Pull Gauge", extra:  false},
  {id:  "p65", sno:  15, resp:  "Opr.", stage:  "PACKING", param:  "CHECK TAP & BAR CODE STICKER", spec:  "NO PEEL OF", method:  "Visual", extra:  false},
  {id:  "p66", sno:  15, resp:  "Opr.", stage:  "PACKING", param:  "Water Defuse", spec:  "Less than 30ml", method:  "Beaker", extra:  false},
  {id:  "p67", sno:  16, resp:  "Opr.", stage:  "FG AREA", param:  "M/C STAKING", spec:  "STAKING HEIGHT NOT BE MORE THEN 3M/C.", method:  "Visual", extra:  false},
  {id:  "p69", sno:  17, resp:  "Technician", stage:  "5S (Production, Store, Quality)", param:  "Production floor", spec:  "", method:  "", extra:  true},
  {id:  "p70", sno:  18, resp:  "Technician", stage:  "5S (Production, Store, Quality)", param:  "Storage Area", spec:  "", method:  "", extra:  true},
];
