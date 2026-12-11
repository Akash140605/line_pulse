import re, json, subprocess
import os
log = subprocess.run(['git','-C','/home/claude/line_pulse','log','--reverse','--format=%h|%ad|%s','--date=format-local:%Y-%m-%d %H:%M'],capture_output=True,text=True,env={**os.environ,'TZ':'Asia/Kolkata'}).stdout.strip().split('\n')
BUG = re.compile(r"(\bfix|\bfixes\b|\bbug|\bwrong\b|\berror|not answering|no longer|\bnever\b|\bagain\b|\(was |clipped|\bmatches\b|\bmissing\b|\bstops\b|hanging|pile-up|killed|kept on save|after a login switch|\bdead\b|late-written|\bstale\b|\bcorrect|timeout|\bfailed\b|\bcut\b|\bjumps?\b|did not|didn't|instead of|\bhung\b|\bstuck\b|\boverlap|right one|double|duplicate|refetch|audit)", re.I)
NEW = re.compile(r"(\bpage\b|\bnew\b|dashboard|\breport\b|tracker|\bform\b|\bsystem\b|\bimport|\bexport|download|\bPDF\b|tunnel|watchdog|login|KPI menu|traceability|maintenance|chooser|\bswitch\b|\boption\b|\bprint\b|capture|\bnotes\b|drawer|popup|pop-up|\bmap\b|roadmap|versions|\bsheet\b|palette|slideshow|animation|animated|\bverification\b|\bregister\b|\bbarcode\b|\btab\b|\bescalation\b|station|\balert)", re.I)
SKIP = re.compile(r"^(Merge|Line Pulse \(EMS dashboard\) source)", re.I)
AREAS = [
  ('HVIR', r'hvir'), ('Tunnel & remote', r'tunnel|remote|cloudflare'), ('Login & users', r'login|password|users? page|\brole\b'),
  ('Hourly analysis', r'hourly|hour matrix|matrix'), ('Live lines & TV', r'live line|live card|\btv\b|live page|running'),
  ('Quality & rework', r'quality|rework|reject|fpy|rty|defect|dismantl'), ('CAPA & RCA', r'capa|rca|why'),
  ('Loss & P&L', r'loss|profit|\bp&l|rupee|₹|\brs\b'), ('KPI', r'\bkpi'), ('Plan & targets', r'plan|target|first hour'),
  ('Model master & cycle', r'model master|cycle|master'), ('Reports & export', r'report|excel|hpr|export|print|pdf|sheet'),
  ('Traceability & stations', r'trace|station|scan|barcode|poka'), ('Maintenance & manpower', r'maintenance|breakdown|manpower|escalation'),
  ('OLE & dashboards', r'ole|availability|performance|dashboard|overview|efficiency'),
  ('Server & setup', r'server|cache|sql|backup|deploy|iis|setup|version|database|store'),
]
def area(t):
    for name, rx in AREAS:
        if re.search(rx, t, re.I): return name
    return 'Screens & design'
LESS = re.compile(r"(^no |\bwithout\b|\bhidden\b|\bremoved\b|taken off|\bone (compact )?row\b|\bnarrower\b|\bcleaned\b|\bonly\b|\bbeside\b)", re.I)
FIXX = re.compile(r"(when the capture task is not running|copies new tester tests)", re.I)
def kind(t):
    if FIXX.search(t): return 'fix'
    if BUG.search(t): return 'fix'
    if LESS.search(t): return 'change'
    if NEW.search(t): return 'new'
    return 'change'
out = []
for ln in log:
    h, at, s = ln.split('|', 2)
    m = re.match(r'^(r\d+(?:\s*[-–]\s*r\d+)?)\s*[:\-]\s*(.*)$', s)
    rel, body = (m.group(1).replace(' ', ''), m.group(2)) if m else ('', s)
    if SKIP.search(s):
        out.append({'id': h, 'at': at, 'rel': rel, 'items': [{'k': 'change', 'a': 'Server & setup', 't': 'Project put under version control (start of this record)'}]}); continue
    parts = [p.strip(' .') for p in re.split(r';\s+', body) if p.strip(' .')]
    items = []
    for p in parts:
        mr = re.search(r'\s*\((r\d+)\)\s*$', p)
        if mr:
            rel = rel or mr.group(1); p = p[:mr.start()].strip(' .')
        if not p: continue
        p = p[0].upper() + p[1:]
        items.append({'k': kind(p), 'a': (area(p) if area(p) != 'Screens & design' else area(body)), 't': p})
    out.append({'id': h, 'at': at, 'rel': rel, 'items': items})
import sys
if len(sys.argv) > 2:   # the release being made now (not committed yet): python3 gen.py r386 'text; text'
    from datetime import datetime, timezone, timedelta
    now = datetime.now(timezone(timedelta(hours=5, minutes=30))).strftime('%Y-%m-%d %H:%M')
    out.append({'id': 'next', 'at': now, 'rel': sys.argv[1], 'items': [{'k': kind(p), 'a': area(p), 't': p} for p in sys.argv[2].split('; ')]})
json.dump(out, open('/home/claude/work/wr/workRecord.json','w'), ensure_ascii=False, separators=(',',':'))
from collections import Counter
c = Counter(i['k'] for e in out for i in e['items'])
print(len(out), sum(len(e['items']) for e in out), c)
