<?php

/**
 * POST /api/auth/login.php — verifies credentials and returns a bearer
 * token. Body: `{username, password}` (`username` may also be an email).
 *
 * Rate limited per IP (DESIGN.md section 13.3): more than
 * `LOGIN_ATTEMPT_LIMIT` attempts from the same address in the last
 * fifteen minutes is rejected before the password is even checked.
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../bootstrap.php';

const LOGIN_ATTEMPT_LIMIT = 10;
const LOGIN_ATTEMPT_WINDOW_MINUTES = 15;

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    et_respond_error('Method not allowed.', 405);
}

$ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';

$recent = $pdo->prepare(
    'SELECT COUNT(*) FROM et_login_attempts WHERE ip = :ip AND attempted_at > (NOW() - INTERVAL :minutes MINUTE)',
);
$recent->execute(['ip' => $ip, 'minutes' => LOGIN_ATTEMPT_WINDOW_MINUTES]);
if ((int) $recent->fetchColumn() >= LOGIN_ATTEMPT_LIMIT) {
    et_respond_error('Too many login attempts. Try again later.', 429);
}

$pdo->prepare('INSERT INTO et_login_attempts (ip) VALUES (:ip)')->execute(['ip' => $ip]);

$input = et_json_input();
$username = trim((string) ($input['username'] ?? ''));
$password = (string) ($input['password'] ?? '');

// Two placeholders bound to the same value, not one reused: PDO's MySQL
// driver runs with PDO::ATTR_EMULATE_PREPARES off (db.php), and MySQL's
// native prepared-statement protocol rejects the same named parameter
// appearing twice in one query.
$stmt = $pdo->prepare('SELECT id, username, email, password_hash FROM et_users WHERE username = :u1 OR email = :u2 LIMIT 1');
$stmt->execute(['u1' => $username, 'u2' => $username]);
$user = $stmt->fetch();

if (!$user || !password_verify($password, $user['password_hash'])) {
    et_respond_error('Invalid username or password.', 401);
}

$pdo->prepare('UPDATE et_users SET last_login_at = NOW() WHERE id = :id')->execute(['id' => $user['id']]);

$config = et_config();
$token = bin2hex(random_bytes(32));
$tokenHash = hash('sha256', $token);
$expiresAt = (new DateTimeImmutable())->modify('+' . (int) ($config['tokenDays'] ?? 30) . ' days');

$pdo->prepare('INSERT INTO et_auth_tokens (user_id, token_hash, expires_at) VALUES (:user_id, :token_hash, :expires_at)')
    ->execute(['user_id' => $user['id'], 'token_hash' => $tokenHash, 'expires_at' => $expiresAt->format('Y-m-d H:i:s')]);

et_respond_ok([
    'token' => $token,
    'user' => ['id' => (int) $user['id'], 'username' => $user['username'], 'email' => $user['email']],
]);
