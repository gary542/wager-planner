<?php
// Shared hosting endpoint. Only the installer hash is shipped with the private ZIP.
declare(strict_types=1);
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function reply(int $status, array $data = []): never {
    http_response_code($status);
    echo json_encode($data ?: ['ok' => $status === 200], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

function writePrivate(string $file, array $contents): void {
    $tmp = $file . '.' . bin2hex(random_bytes(8));
    $json = json_encode($contents, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    if (file_put_contents($tmp, $json) !== strlen($json) || !rename($tmp, $file)) {
        @unlink($tmp);
        throw new RuntimeException('Save failed');
    }
}

function readPrivate(string $file, array $fallback): array {
    if (!file_exists($file)) return $fallback;
    return (array)json_decode(file_get_contents($file), false, 512, JSON_THROW_ON_ERROR);
}

function validPin($value): bool {
    return is_string($value) && preg_match('/^[0-9]{6}$/D', $value) === 1;
}

set_exception_handler(function (Throwable $failure) { reply(500, ['error' => 'storage']); });
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_X_PLANNER'] ?? '') !== '1'
    || strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
    reply(403);
}
$secure = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
if (!$secure && !in_array($_SERVER['REMOTE_ADDR'], ['127.0.0.1', '::1'], true)) reply(403, ['error' => 'https']);
$raw = file_get_contents('php://input', false, null, 0, 8388609);
if (strlen($raw) > 8388608) reply(413);
$request = json_decode($raw);
if (!is_object($request)) reply(400);
$action = $request->action ?? '';

umask(0077);
$root = realpath($_SERVER['DOCUMENT_ROOT']);
if (!$root) reply(500, ['error' => 'storage']);
$dir = getenv('WAGER_DATA_DIR') ?: dirname($root) . '/.wager-planner-' . substr(hash('sha256', __DIR__), 0, 16);
if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) reply(500, ['error' => 'storage']);
$dir = realpath($dir);
if (!$dir || str_starts_with($dir . '/', $root . '/')) reply(500, ['error' => 'storage']);
$accountFile = "$dir/account.json";
$dataFile = "$dir/planner.json";
$lock = fopen("$dir/lock", 'c');
if (!$lock || !flock($lock, LOCK_EX)) reply(503);

$account = readPrivate($accountFile, []);
if (!$account) {
    $initial = getenv('WAGER_PIN');
    $hash = validPin($initial) ? password_hash($initial, PASSWORD_DEFAULT)
        : (is_file(__DIR__ . '/setup.php') ? require __DIR__ . '/setup.php' : null);
    if (!$hash) reply(503, ['error' => 'setup']);
    $account = ['hash' => $hash, 'generation' => 1, 'failures' => 0, 'until' => 0];
    writePrivate($accountFile, $account);
}

session_name('wager_session');
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');
ini_set('session.gc_maxlifetime', '43200');
session_save_path($dir);
session_set_cookie_params(['httponly' => true, 'secure' => $secure, 'samesite' => 'Strict', 'path' => dirname($_SERVER['SCRIPT_NAME'])]);
if ($action === 'login' || isset($_COOKIE[session_name()])) {
    if (!session_start()) reply(500, ['error' => 'storage']);
}
if ($action === 'logout') {
    if (session_status() === PHP_SESSION_ACTIVE) session_destroy();
    setcookie(session_name(), '', ['expires' => 1, 'path' => dirname($_SERVER['SCRIPT_NAME']), 'secure' => $secure, 'httponly' => true, 'samesite' => 'Strict']);
    reply(200);
}
if ($action !== 'login' && (($_SESSION['generation'] ?? null) !== $account['generation']
    || ($_SESSION['expiry'] ?? 0) <= time())) reply(401);

if ($action === 'login' || $action === 'change') {
    if ($account['until'] > time()) reply(429, ['wait' => $account['until'] - time()]);
    if (!validPin($request->pin ?? null) || ($action === 'change' && !validPin($request->next ?? null))) reply(400);
    if (!password_verify($request->pin, $account['hash'])) {
        if (++$account['failures'] >= 5) {
            $account['until'] = time() + 60;
            $account['failures'] = 0;
        }
        writePrivate($accountFile, $account);
        reply($account['until'] > time() ? 429 : 401, ['wait' => 60]);
    }
    $account['failures'] = $account['until'] = 0;
    if ($action === 'change') {
        $account['hash'] = password_hash($request->next, PASSWORD_DEFAULT);
        $account['generation']++;
    }
    writePrivate($accountFile, $account);
    if (!session_regenerate_id(true)) reply(500);
    $_SESSION = ['generation' => $account['generation'], 'expiry' => time() + 43200];
    if ($action === 'change') reply(200);
}

$current = readPrivate($dataFile, ['revision' => 0, 'data' => null]);
if ($action === 'open' || $action === 'login') reply(200, $current);
if ($action !== 'save') reply(400);
$data = $request->data ?? null;
if (!is_object($data) || ($data->version ?? 0) !== 3 || !is_object($data->days ?? null)
    || !is_string($data->selectedDate ?? null) || !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $data->selectedDate)
    || !is_string($request->writeId ?? null) || !preg_match('/^[a-f0-9]{32}$/D', $request->writeId)) reply(400);
if ($request->writeId === ($current['writeId'] ?? null)) reply(200, ['revision' => $current['revision']]);
if (($request->revision ?? null) !== $current['revision']) reply(409);
$revision = $current['revision'] + 1;
writePrivate($dataFile, ['revision' => $revision, 'data' => $data, 'writeId' => $request->writeId]);
reply(200, ['revision' => $revision]);
