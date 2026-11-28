<?php

/**
 * POST /api/auth/register.php — creates an account and immediately logs
 * it in, returning a bearer token the same way login.php does.
 *
 * Body: `{username, email, password}`.
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    et_respond_error('Method not allowed.', 405);
}

$input = et_json_input();
$username = trim((string) ($input['username'] ?? ''));
$email = trim((string) ($input['email'] ?? ''));
$password = (string) ($input['password'] ?? '');

if (!preg_match('/^[A-Za-z0-9_]{3,32}$/', $username)) {
    et_respond_error('Username must be 3-32 characters: letters, numbers, underscore only.');
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    et_respond_error('A valid email address is required.');
}
if (strlen($password) < 8) {
    et_respond_error('Password must be at least 8 characters.');
}

$exists = $pdo->prepare('SELECT id FROM et_users WHERE username = :username OR email = :email LIMIT 1');
$exists->execute(['username' => $username, 'email' => $email]);
if ($exists->fetch()) {
    et_respond_error('That username or email is already registered.', 409);
}

$passwordHash = password_hash($password, PASSWORD_DEFAULT);
$insert = $pdo->prepare(
    'INSERT INTO et_users (username, email, password_hash) VALUES (:username, :email, :password_hash)',
);
$insert->execute(['username' => $username, 'email' => $email, 'password_hash' => $passwordHash]);
$userId = (int) $pdo->lastInsertId();

$config = et_config();
$token = bin2hex(random_bytes(32));
$tokenHash = hash('sha256', $token);
$expiresAt = (new DateTimeImmutable())->modify('+' . (int) ($config['tokenDays'] ?? 30) . ' days');

$pdo->prepare('INSERT INTO et_auth_tokens (user_id, token_hash, expires_at) VALUES (:user_id, :token_hash, :expires_at)')
    ->execute(['user_id' => $userId, 'token_hash' => $tokenHash, 'expires_at' => $expiresAt->format('Y-m-d H:i:s')]);

et_respond_ok(['token' => $token, 'user' => ['id' => $userId, 'username' => $username, 'email' => $email]], 201);
