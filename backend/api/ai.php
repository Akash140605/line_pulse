<?php
/**
 * ai.php (18-12-2026, plant: "AI pura acche se banao — model set karke, data to hai hi, apna setup karke host, lightweight LLM").
 * Dixon AI asks a small language model that runs on the development server (.111, Ollama, http://127.0.0.1:11434) — the
 * plant's numbers never leave the plant.
 *
 * POST { question, context }   context = the Dixon AI page's numbers (period, lines, totals, reasons, defects, slow models)
 *   → { ok, answer, model, ms }
 * GET                           → { ok, ready, model, where }   (is the model there?)
 *
 * The production server (.162, it has config/release.php) has no model: it passes the question on to the development
 * server's ai.php with the release key (header X-EMS-AI-Peer), as lib/peer.php does for a line's backup. The development
 * server accepts such a request only from the plant network and only with its own key (data/release/key.txt).
 * One question at a time (a lock), the answer in at most AI_TIMEOUT seconds; the model is told to answer only from the
 * numbers it is given.
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/../lib/auth.php';
require_once __DIR__ . '/../lib/store.php';
require_once __DIR__ . '/../lib/peer.php';

const AI_URL = 'http://127.0.0.1:11434';
const AI_MODEL = 'qwen2.5:3b';
const AI_TIMEOUT = 150;
const AI_MAX_CONTEXT = 24000;   // characters of numbers sent to the model

function ai_out(array $j, int $code = 200): void { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store'); echo json_encode($j, JSON_UNESCAPED_UNICODE); exit; }

function ai_http(string $url, ?string $body, array $headers, int $timeout): array
{
    if (!function_exists('curl_init')) return [0, null];
    $ch = curl_init($url);
    $opt = [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => $timeout, CURLOPT_HTTPHEADER => $headers, CURLOPT_FOLLOWLOCATION => false];
    if ($body !== null) { $opt[CURLOPT_POST] = true; $opt[CURLOPT_POSTFIELDS] = $body; }
    curl_setopt_array($ch, $opt);
    $out = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return [$code, $out === false ? null : (string)$out];
}

/** the model of this server (Ollama): is it there? */
function ai_local_ready(): bool
{
    [$code, $out] = ai_http(AI_URL . '/api/tags', null, ['Accept: application/json'], 4);
    if ($code !== 200 || !$out) return false;
    $j = json_decode($out, true);
    foreach ((array)($j['models'] ?? []) as $m) if (str_starts_with((string)($m['name'] ?? ''), AI_MODEL)) return true;
    return false;
}

const AI_SYSTEM = <<<'TXT'
You are "Dixon AI", the production analyst of Dixon's washing machine assembly plant (lines 1–4).
You get the plant's NUMBERS as JSON (period, every line's plan, target, actual, achieved %, OLE of each line (olePct) and PE = Plant Efficiency of all lines together (pePct), both = Availability × Performance × Quality;
a single line is always called OLE, never PE — PE is only the whole plant,
planned / run / idle hours, stops, top idle reason, cycle time actual vs standard, rework, FPY, UPPH, P&L in rupees, hour-by-hour
actual vs plan, top idle reasons, top defects, slowest models).
Rules:
- Answer ONLY from these numbers. Never invent a number, a reason or a name that is not in the data. If the data does not have it, say so in one line.
- Be short and in points: numbers first (qty, %, hours, minutes, rupees). No theory, no general advice.
- Name the line, the hour, the reason, the defect or the model the numbers point to; end with 1–3 concrete actions taken from the numbers.
- Reply in the user's language: Hinglish (Roman Hindi + English) if the question is in Hinglish, else English.
- P&L: a positive value is a loss, a negative value is a profit.
TXT;

/** ask the model of this server */
function ai_ask_local(string $q, string $ctx): array
{
    $lock = @fopen(sys_get_temp_dir() . '/ems_ai.lock', 'c');
    if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) { ai_out(['ok' => false, 'error' => 'Dixon AI is answering another question — try again in a moment.'], 429); }
    $t0 = microtime(true);
    $payload = json_encode([
        'model' => AI_MODEL, 'stream' => false,
        'options' => ['temperature' => 0.2, 'num_ctx' => 8192, 'num_predict' => 600],
        'messages' => [
            ['role' => 'system', 'content' => AI_SYSTEM],
            ['role' => 'user', 'content' => "DATA (JSON):\n" . $ctx . "\n\nQUESTION: " . $q],
        ],
    ], JSON_UNESCAPED_UNICODE);
    [$code, $out] = ai_http(AI_URL . '/api/chat', $payload, ['Content-Type: application/json'], AI_TIMEOUT);
    if ($lock) { flock($lock, LOCK_UN); fclose($lock); }
    if ($code !== 200 || !$out) return ['ok' => false, 'error' => 'The Dixon AI model did not answer (is Ollama running on the development server?).'];
    $j = json_decode($out, true);
    $a = trim((string)($j['message']['content'] ?? ''));
    if ($a === '') return ['ok' => false, 'error' => 'The model gave no answer.'];
    return ['ok' => true, 'answer' => $a, 'model' => AI_MODEL, 'ms' => (int)round((microtime(true) - $t0) * 1000)];
}

$m = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// a question passed on by the production server (never passed on again)
if (isset($_SERVER['HTTP_X_EMS_AI_PEER'])) {
    $kf = store_dir() . '/release/key.txt';
    $key = is_file($kf) ? trim((string)@file_get_contents($kf)) : '';
    $sent = (string)$_SERVER['HTTP_X_EMS_AI_PEER'];
    if (!(store_private_ip(store_client_ip()) && $m === 'POST' && strlen($key) >= 20 && $sent !== '' && hash_equals($key, $sent))) ai_out(['ok' => false, 'error' => 'Not allowed.'], 403);
    $raw = (string)file_get_contents('php://input');
    if (strlen($raw) > 200000) ai_out(['ok' => false, 'error' => 'Too large'], 413);
    $b = json_decode($raw, true);
    $q = trim((string)($b['question'] ?? '')); $ctx = (string)($b['context'] ?? '');
    if ($q === '') ai_out(['ok' => false, 'error' => 'No question'], 400);
    ai_out(ai_ask_local(mb_substr($q, 0, 500), mb_substr($ctx, 0, AI_MAX_CONTEXT)));
}

$me = auth_guard('view', true);   // any login may ask (the answer only uses the numbers its own page sent)
$cfg = peer_cfg();                // the production server: the development server's api folder + key; the development server: null

if ($m === 'GET') {
    if ($cfg) ai_out(['ok' => true, 'ready' => null, 'model' => AI_MODEL, 'where' => 'development server']);
    ai_out(['ok' => true, 'ready' => ai_local_ready(), 'model' => AI_MODEL, 'where' => 'this server']);
}

$body = store_begin();
$q = trim((string)($body['question'] ?? ''));
$ctxv = $body['context'] ?? null;
$ctx = is_string($ctxv) ? $ctxv : json_encode($ctxv, JSON_UNESCAPED_UNICODE);
if ($q === '') ai_out(['ok' => false, 'error' => 'Type a question.'], 400);
$q = mb_substr($q, 0, 500);
$ctx = mb_substr((string)$ctx, 0, AI_MAX_CONTEXT);

if ($cfg) {   // production server → the development server's model
    [$code, $out] = ai_http($cfg['api'] . 'ai.php', json_encode(['question' => $q, 'context' => $ctx], JSON_UNESCAPED_UNICODE),
        ['Content-Type: application/json', 'Accept: application/json', 'X-EMS-AI-Peer: ' . $cfg['key']], AI_TIMEOUT + 10);
    $j = $out ? json_decode($out, true) : null;
    if (!is_array($j)) ai_out(['ok' => false, 'error' => 'Dixon AI (on the development server) could not be reached.'], 502);
    ai_out($j, $code === 200 ? 200 : ($code ?: 502));
}
ai_out(ai_ask_local($q, $ctx));
