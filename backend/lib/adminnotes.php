<?php
/** 11-12-2026: the admin notes (api/adminnotes.php) — pure functions, tested by tests/adminnotes_test.php */

const AN_CATS = ['Servers', 'Database', 'Tasks', 'Tunnel', 'Updates', 'Security', 'Backups', 'HVIR', 'Pending', 'Other'];

/** the setup notes as of 11-12-2026 (no passwords or keys: only where things are and how they work) */
function an_seed_notes(): array
{
    return [
        ['Servers', 'Two web servers', "• 192.168.2.111 (DESKTOP-I5C7LOO) — development PC: changes are made and published here. http://192.168.2.111:8080/ems-dashboard/frontend/dist/\n• 192.168.2.162 (WIN-SO1V37P008K) — host for everyone: takes every published version by itself. http://192.168.2.162:8080/ems-dashboard/frontend/dist/\n• Both: XAMPP in C:\\xampp, the app in C:\\xampp\\htdocs\\ems-dashboard, Apache on port 8080.", true],
        ['Database', 'Settings database: EMS_LinePulse_App on .162', "• SQL Server on .162 holds EMS_LinePulse_App — only this app's own settings (model master, plans, roadmap, maintenance, KPI setup, targets …) and the HVIR copy (dbo.HvirCapture). No production data.\n• .111 and .162 BOTH read and write this one database, so a change on one server shows on the other within ~3 s.\n• If the database is down, each server goes on with its own JSON copy (backend\\data) and copies the changes in when it is back.\n• Made by deploy\\lan2\\setup_162.ps1 (SQL logins on, TCP 1433, firewall: only .111); the app made the database and its tables itself.", true],
        ['Database', 'Live plant databases: READ ONLY', "• The line databases and the HVIR tester's database are only READ (SELECT). Nothing in them is ever written, changed or deleted by Dixon MES.\n• Their connection settings are in backend\\config (db.php, hvir.php) on each server — never in git, never copied between servers.", true],
        ['Tasks', 'Scheduled tasks on .162 (all as SYSTEM: run without login, after a restart too)', "• Dixon MES update — every 2 min: takes the newest published version from .111 (release key in backend\\config\\release.php).\n• Dixon MES HVIR capture — every minute: reads the HVIR tester every 10 s (SELECT only) and keeps every new / changed test in dbo.HvirCapture.\n• Dixon MES tunnel keep — every minute: keeps the Cloudflare tunnel of .162 running.", false],
        ['Tasks', 'Scheduled tasks on .111', "• Dixon MES tunnel keep — every minute, as SYSTEM (since 11-12-2026): keeps the tunnel of .111 running.\n• Line backup — copies the 4 line databases into EMS_Backup_Line1–4 on .111 (copies only, the live DBs are read).", false],
        ['Tunnel', 'Remote access (Cloudflare quick tunnel)', "• Each server runs its own tunnel with its own https://….trycloudflare.com address (Reports → Remote Access shows it).\n• The address CHANGES after every restart of the tunnel / PC (free quick tunnel). For one fixed address: a named tunnel in the plant's own Cloudflare account (same page).\n• The tunnel leads only to the remote door 127.0.0.1:8090 (app + API only; config files, data, phpMyAdmin are refused).\n• Stop it only with the Stop button on Remote Access of that server.\n• .162 was set up by deploy\\lan2\\setup_tunnel_162.ps1 (cloudflared in C:\\Program Files (x86)\\cloudflared).", false],
        ['Updates', 'How a change reaches everyone', "• The change is made and tested on .111, then published (Reports → Versions, or the release publish).\n• .162 takes it within 2 minutes (task Dixon MES update). Versions page shows what .162 runs.\n• Never edit files on .162 by hand: the next update puts the published file back.", false],
        ['Security', 'Rules', "• Never write passwords, keys or tokens in these notes, in chat or in git.\n• Files that stay on each server only: backend\\config\\*.php (connection settings), backend\\data (users, logins key, JSON copies, logs).\n• From outside the plant (tunnel) only the app opens; saving from outside can be switched off on Remote Access (Make it read only).", true],
        ['Backups', 'What is backed up', "• Line data: EMS_Backup_Line1–4 on .111 (the backup log shows each copy).\n• Settings: EMS_LinePulse_App on .162 — keep a SQL Server backup of it (it is the one copy of the settings).\n• Model master: a JSON backup is written before every bulk change (backend\\data).", false],
        ['HVIR', 'HVIR tests', "• The tester rewrites the last test of a panel, so Dixon MES keeps its own copy (dbo.HvirCapture) — the HVIR page reads that copy (badge \"Every test · our copy\").\n• Serial = our own counter per model + line + day.\n• Only tests from the day the capture started are in the copy; older ones were overwritten by the tester before.", false],
        ['Pending', 'Open points (11-12-2026)', "• RMSA1005NNNHS: cycle time 20 s (master) or 21 s (list) — to decide.\n• HVIR \"last saved\" time shows in UTC — to be fixed.\n• Line-written maintenance stops are not yet in Breakdown % / MTTR.\n• Scan station: TEST mode only (no LIVE until approved).", false],
    ];
}

function an_seed(string $now): array
{
    $items = [];
    foreach (an_seed_notes() as $i => [$c, $t, $b, $p]) $items[] = ['id' => 'n' . str_pad((string)($i + 1), 3, '0', STR_PAD_LEFT), 'cat' => $c, 'title' => $t, 'body' => $b, 'pinned' => $p, 'createdAt' => $now, 'updatedAt' => $now, 'updatedBy' => 'setup'];
    return ['items' => $items, 'log' => []];
}

function an_text($v, int $n, bool $multi): string
{
    $v = str_replace(["\r\n", "\r"], "\n", (string)$v);
    $v = preg_replace($multi ? '/[\x00-\x08\x0B-\x1F\x7F]+/u' : '/[\x00-\x1F\x7F]+/u', ' ', $v);
    return mb_substr(trim((string)$v), 0, $n);
}

function an_clean_item(array $it): array
{
    $cat = in_array($it['cat'] ?? '', AN_CATS, true) ? $it['cat'] : 'Other';
    return ['cat' => $cat, 'title' => an_text($it['title'] ?? '', 120, false), 'body' => an_text($it['body'] ?? '', 6000, true), 'pinned' => !empty($it['pinned'])];
}

/** a note that looks like it holds a secret: "password: x", "pwd=", "key: …", "token …" with a value, or a long random word */
function an_secret_like(string $t): bool
{
    if (preg_match('/\b(pass(word)?|pwd|secret|token|api[ _-]?key|release[ _-]?key)\s*[:=]\s*\S{4,}/iu', $t)) return true;
    return (bool)preg_match('/\b(?=[A-Za-z0-9_\-]*\d)(?=[A-Za-z0-9_\-]*[A-Za-z])[A-Za-z0-9_\-]{40,}\b/u', $t);
}

function an_save(array $d, array $new, string $id, string $who, string $now): array
{
    $d['log'] = $d['log'] ?? [];
    $found = false;
    foreach ($d['items'] as &$x) if ($id !== '' && $x['id'] === $id) { $x = array_merge($x, $new, ['updatedAt' => $now, 'updatedBy' => $who]); $found = true; }
    unset($x);
    if (!$found) {
        $n = 1; foreach ($d['items'] as $x) $n = max($n, (int)substr((string)$x['id'], 1) + 1);
        $d['items'][] = array_merge($new, ['id' => 'n' . str_pad((string)$n, 3, '0', STR_PAD_LEFT), 'createdAt' => $now, 'updatedAt' => $now, 'updatedBy' => $who]);
    }
    array_unshift($d['log'], ['at' => $now, 'by' => $who, 'title' => $new['title'], 'what' => $found ? 'changed' : 'added']);
    $d['log'] = array_slice($d['log'], 0, 300);
    return $d;
}

function an_delete(array $d, string $id, string $who, string $now): array
{
    $d['items'] = $d['items'] ?? [];
    $gone = array_values(array_filter($d['items'], fn($x) => $x['id'] === $id));
    $d['items'] = array_values(array_filter($d['items'], fn($x) => $x['id'] !== $id));
    if ($gone) { $d['log'] = $d['log'] ?? []; array_unshift($d['log'], ['at' => $now, 'by' => $who, 'title' => $gone[0]['title'], 'what' => 'deleted']); }
    return $d;
}

/** add back the setup notes whose title is not there any more (a deleted one comes back only when asked) */
function an_reseed(array $d, string $now, string $who): array
{
    $d['items'] = $d['items'] ?? [];
    $have = array_map(fn($x) => mb_strtolower($x['title']), $d['items']);
    foreach (an_seed($now)['items'] as $s) if (!in_array(mb_strtolower($s['title']), $have, true)) $d = an_save($d, ['cat' => $s['cat'], 'title' => $s['title'], 'body' => $s['body'], 'pinned' => $s['pinned']], '', $who, $now);
    return $d;
}
