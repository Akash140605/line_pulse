<?php
/**
 * 28-12-2026 (plant: "aage se Not set na aaye"): the department a loss / rework row most likely belongs to — the rules of the screen
 * (frontend/src/utils/deptRules.js guessDept; tests/deptguess_test.php compares both). Used when a row comes without a department.
 */
declare(strict_types=1);

const DEPT_CAT = ['moulding' => 'Moulding QA', 'part' => 'Supplier', 'assy' => 'Prod', 'process' => 'Prod', 'production' => 'Prod', 'kitting store' => 'Kitting Store', 'plastic store' => 'Moulding Store', 'sub assy' => 'Sub Assy', 'supplier' => 'Supplier'];
const DEPT_RULES = [
    ['~xml|bar ?code~i', 'IT'],
    ['~new manpower|manpower shortage~i', 'Prod'],
    ['~(glass(?! lid)|spin lid).*(shortage|short\b)~i', 'Sub Assy'],
    ['~(flap|filter|water channel|back cover).*(shortage|short\b|not available)|seal bell?ow.*leak~i', 'Moulding Store'],
    ['~noise~i', 'IQC'],
    ['~fitment|bubble~i', 'Moulding QA'],
    ['~(panel|pulsator|control table|cascade|lid|tub|base|cover|cap|knob|plastic|moulded).*(shortage|short|not available)~i', 'Moulding Store'],
    ['~shortage|short supply|not available|not received|material not|no material|kitting~i', 'Kitting Store'],
    ['~touching|colour variation|color variation~i', 'Moulding QA'],
    ['~drain.*leak|drain assy|hose~i', 'Supplier'],
    ['~barcode|bar code|xml|scan(ner)? error|scan|software|system|server|network|label print|printer|sap|mes\b|rentomojo~i', 'IT'],
    ['~breakdown|machine|jig|fixture|conveyor|power cut|power fail|compressor|air pressure|nut ?runner|tester|tool|robot|leak tester|maint~i', 'Maint'],
    ['~model change|changeover|change over|manpower|operator|absent|training|meeting|trial|line setting|productivity|line balancing~i', 'Prod'],
    ['~scratch|broken|crack|flash|bubble|burr|dent|short shot|warp|silver|black spot|weld line|moulding|mould|deco|colour|color|shade|sink mark|damage~i', 'Moulding QA'],
    ['~motor|pcb|wire|harness|sensor|valve|switch|ir fail|no power|electrical|buzzer|display|board|capacitor|pump|supplier|vendor~i', 'Supplier'],
    ['~leak|loose|not tight|screw|missing|miss|touching|noise|angle|wrong|reverse|gap|fitment|not fixed|not fit|bend|assembly|assy|glass|lid|cap~i', 'Prod'],
];
function dept_none(string $d): bool { return in_array(strtolower(trim($d)), ['', 'not set', 'not given', '-', '—'], true); }
function dept_guess(string $reason, string $cat = ''): string
{
    $c = DEPT_CAT[strtolower(trim($cat))] ?? null;
    if ($c !== null) return $c;
    foreach (DEPT_RULES as [$re, $d]) if (preg_match($re, trim($reason))) return $d;
    return 'Prod';
}
