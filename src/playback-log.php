<?php
// Write-only diagnostics for the LAN site. Restrict HTTP access to the log separately.
ini_set('display_errors', '0');
header('Cache-Control: no-store');

function finishLog($status)
{
    http_response_code($status);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    finishLog(405);
}
if (!preg_match('~^application/json(?:\s*;|$)~i', $_SERVER['CONTENT_TYPE'] ?? '')) {
    finishLog(415);
}
$raw = file_get_contents('php://input', false, null, 0, 4097);
if ($raw === false || strlen($raw) > 4096) {
    finishLog(413);
}
$record = json_decode($raw, true, 3);
$fields = ['run', 'seq', 'attempt', 'event', 'receiver', 'item', 'source', 'deviceId', 'playSessionId', 'profile',
    'player', 'detail', 'method', 'container', 'video', 'audio', 'targetVideo',
    'targetAudio', 'reasons', 'position'];
if (!is_array($record) || !isset($record['run'], $record['seq'], $record['event']) ||
    array_diff(array_keys($record), $fields)) {
    finishLog(400);
}
foreach ($record as $name => $value) {
    if (in_array($name, ['seq', 'attempt', 'position'], true)) {
        if (!is_int($value) || $value < 0) {
            finishLog(400);
        }
    } elseif (!is_string($value) || !preg_match('~\A[a-zA-Z0-9 .,():_/-]{1,256}\z~', $value)) {
        finishLog(400);
    }
}
$path = getenv('HBBTV_PLAYBACK_LOG') ?: __DIR__ . '/logfile.txt';
if (!is_file($path) || is_link($path)) {
    finishLog(503);
}
$file = fopen($path, 'ab');
if (!$file || !flock($file, LOCK_EX)) {
    finishLog(503);
}
$line = json_encode(['utc' => gmdate('c')] + $record, JSON_UNESCAPED_SLASHES) . "\n";
$stat = fstat($file);
if (!$stat) {
    finishLog(503);
}
if ($stat['size'] + strlen($line) > 5 * 1024 * 1024) {
    finishLog(507);
}
$saved = fwrite($file, $line) === strlen($line) && fflush($file);
fclose($file);
finishLog($saved ? 204 : 503);
