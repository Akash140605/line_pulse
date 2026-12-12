<?php
/**
 * appleads.php (12-12-2026, plant: "admin se download apk ka bhi button do yrr download krte time name email number le le").
 * Who installed the Line Pulse app on a phone: before the install the person gives a name, an e-mail and a mobile number;
 * they are kept in the store 'app_leads' and the admin sees the list (page "App downloads"). Pure functions — the tests
 * call them with made-up values.
 */
declare(strict_types=1);

const AL_MAX_KEEP = 5000;      // the newest 5000 are kept
const AL_PER_IP_HOUR = 6;      // at most 6 forms an hour from one address (a bot filling the form)

/** a clean lead, or an error text */
function al_clean(array $in)
{
    $name = mb_substr(trim(preg_replace('/\s+/u', ' ', strip_tags((string)($in['name'] ?? '')))), 0, 60);
    $email = trim((string)($in['email'] ?? ''));
    $mob = preg_replace('/[^0-9+]/', '', (string)($in['mobile'] ?? ''));
    if (mb_strlen($name) < 2) return 'Please write your name';
    if (!preg_match('/\p{L}/u', $name)) return 'Please write your name';
    if (strlen($email) > 80 || !filter_var($email, FILTER_VALIDATE_EMAIL)) return 'Please write a correct e-mail';
    // India: 10 digits starting 6-9, a +91 / 91 / 0 in front is allowed
    $d = preg_replace('/^(\+?91|0)(?=\d{10}$)/', '', $mob);
    if (!preg_match('/^[6-9]\d{9}$/', $d)) return 'Please write a correct 10-digit mobile number';
    $dev = mb_substr(trim(strip_tags((string)($in['device'] ?? ''))), 0, 160);
    $how = in_array(($in['how'] ?? ''), ['prompt', 'manual', 'ios'], true) ? (string)$in['how'] : 'manual';
    return ['name' => $name, 'email' => strtolower($email), 'mobile' => $d, 'device' => $dev, 'how' => $how];
}

/** too many forms from this address in the last hour */
function al_throttled(array $doc, string $ip, int $now): bool
{
    $n = 0;
    foreach ((array)($doc['items'] ?? []) as $it) if (($it['ip'] ?? '') === $ip && (int)($it['t'] ?? 0) > $now - 3600) $n++;
    return $n >= AL_PER_IP_HOUR;
}

/** add one lead; the same mobile again only updates its row (count + last time) */
function al_add(array $doc, array $lead, string $ip, int $now, string $at, string $host): array
{
    $items = array_values((array)($doc['items'] ?? []));
    foreach ($items as $i => $it) {
        if (($it['mobile'] ?? '') === $lead['mobile']) {
            $items[$i] = array_merge($it, $lead, ['ip' => $ip, 't' => $now, 'last' => $at, 'host' => $host, 'n' => (int)($it['n'] ?? 1) + 1]);
            $doc['items'] = $items;
            return $doc;
        }
    }
    $id = substr(sha1($lead['mobile'] . $now . $ip), 0, 10);
    $items[] = $lead + ['id' => $id, 'ip' => $ip, 't' => $now, 'at' => $at, 'last' => $at, 'host' => $host, 'n' => 1];
    if (count($items) > AL_MAX_KEEP) $items = array_slice($items, -AL_MAX_KEEP);
    $doc['items'] = $items;
    return $doc;
}

function al_delete(array $doc, string $id): array
{
    $doc['items'] = array_values(array_filter((array)($doc['items'] ?? []), fn($it) => ($it['id'] ?? '') !== $id));
    return $doc;
}
