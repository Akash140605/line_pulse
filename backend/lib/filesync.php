<?php
/**
 * filesync.php (10-12-2026, plant: "photos bhi .162 pe ho") — the uploaded files (RCA evidence, profile pictures) of
 * backend/data/files kept in the shared settings database too (dbo.AppFiles), so every web server has them:
 *   - an upload is written to this PC's folder AND to the database (filesync_put);
 *   - a file missing in this PC's folder is fetched from the database and kept here (filesync_get);
 *   - the backup task pushes files the database does not have yet (filesync_push_all), e.g. uploads made while it was down.
 * Only when config/appdb.php says shared — one web server keeps working with its folder only, as before.
 * The line databases are never touched.
 */
declare(strict_types=1);
require_once __DIR__ . '/store.php';

function filesync_on(): bool { return appdb_shared(); }

function filesync_table(PDO $a): void
{
    static $done = [];
    $k = spl_object_id($a);
    if (isset($done[$k])) return;
    if (appdb_driver($a) === 'sqlite') $a->exec('CREATE TABLE IF NOT EXISTS AppFiles (Id TEXT PRIMARY KEY, Ext TEXT NOT NULL, Data BLOB NOT NULL, Size INTEGER NOT NULL, SavedAt TEXT NOT NULL)');
    else $a->exec("IF OBJECT_ID(N'dbo.AppFiles') IS NULL CREATE TABLE dbo.AppFiles (Id char(24) NOT NULL PRIMARY KEY, Ext varchar(8) NOT NULL,
        Data varbinary(max) NOT NULL, Size int NOT NULL, SavedAt datetime2(0) NOT NULL CONSTRAINT DF_AppFiles_SavedAt DEFAULT SYSDATETIME())");
    $done[$k] = true;
}

/** the ids the database has */
function filesync_ids(PDO $a): array
{
    filesync_table($a);
    return array_flip(array_map('strval', $a->query('SELECT Id FROM ' . (appdb_driver($a) === 'sqlite' ? '' : 'dbo.') . 'AppFiles')->fetchAll(PDO::FETCH_COLUMN)));
}

/** one file into the database (nothing when it is there already) */
function filesync_put_db(PDO $a, string $id, string $ext, string $raw): bool
{
    filesync_table($a);
    $t = appdb_driver($a) === 'sqlite' ? '' : 'dbo.';
    $c = $a->prepare("SELECT COUNT(*) FROM {$t}AppFiles WHERE Id = ?"); $c->execute([$id]);
    if ((int)$c->fetchColumn() > 0) return false;
    $st = $a->prepare("INSERT INTO {$t}AppFiles (Id, Ext, Data, Size, SavedAt) VALUES (?, ?, ?, ?, ?)");
    $st->bindValue(1, $id); $st->bindValue(2, $ext);
    if (appdb_driver($a) === 'sqlsrv') $st->bindParam(3, $raw, PDO::PARAM_LOB, 0, PDO::SQLSRV_ENCODING_BINARY); else $st->bindParam(3, $raw, PDO::PARAM_LOB);
    $st->bindValue(4, strlen($raw), PDO::PARAM_INT); $st->bindValue(5, appdb_now());
    $st->execute();
    return true;
}

/** [ext, bytes] of a file in the database, or null */
function filesync_get_db(PDO $a, string $id): ?array
{
    filesync_table($a);
    $st = $a->prepare('SELECT Ext, Data FROM ' . (appdb_driver($a) === 'sqlite' ? '' : 'dbo.') . 'AppFiles WHERE Id = ?');
    $st->execute([$id]);
    $ext = null; $data = null;
    $st->bindColumn(1, $ext);
    if (appdb_driver($a) === 'sqlsrv') $st->bindColumn(2, $data, PDO::PARAM_LOB, 0, PDO::SQLSRV_ENCODING_BINARY); else $st->bindColumn(2, $data, PDO::PARAM_LOB);
    if (!$st->fetch(PDO::FETCH_BOUND)) return null;
    if (is_resource($data)) $data = stream_get_contents($data);
    return [(string)$ext, (string)$data];
}

/** after an upload: the file into the database too (when shared); a failure is left for the backup task */
function filesync_put(string $dir, string $id, string $ext): void
{
    if (!filesync_on() || !($a = appdb())) return;
    try { $raw = (string)@file_get_contents("$dir/$id.$ext"); if ($raw !== '') filesync_put_db($a, $id, $ext, $raw); } catch (Throwable $e) { /* pushed later */ }
}

/** a file missing here: from the database into this PC's folder; true when it is here now */
function filesync_get(string $dir, string $id, string $ext): bool
{
    if (is_file("$dir/$id.$ext")) return true;
    if (!filesync_on() || !($a = appdb())) return false;
    try {
        $x = filesync_get_db($a, $id);
        if (!$x || $x[0] !== $ext || $x[1] === '') return false;
        if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) return false;
        $tmp = "$dir/$id.$ext.tmp" . getmypid();
        if (file_put_contents($tmp, $x[1]) === false) return false;
        if (!@rename($tmp, "$dir/$id.$ext")) { @copy($tmp, "$dir/$id.$ext"); @unlink($tmp); }
        return is_file("$dir/$id.$ext");
    } catch (Throwable $e) { return false; }
}

/** every file of this PC's folder that the database does not have yet → [pushed, already there, failed] */
function filesync_push_all(string $dir, int $max = 500): array
{
    $n = [0, 0, 0];
    if (!filesync_on() || !is_dir($dir) || !($a = appdb())) return $n;
    $have = filesync_ids($a);
    foreach (glob("$dir/*.*") ?: [] as $f) {
        if (!preg_match('/^([a-f0-9]{24})\.([a-z]{2,5})$/', basename($f), $m)) continue;
        if (isset($have[$m[1]])) { $n[1]++; continue; }
        if ($n[0] >= $max) break;
        try { filesync_put_db($a, $m[1], $m[2], (string)file_get_contents($f)) ? $n[0]++ : $n[1]++; } catch (Throwable $e) { $n[2]++; }
    }
    return $n;
}
