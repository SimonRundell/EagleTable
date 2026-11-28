<?php

/**
 * POST /api/auth/logout.php — deletes the current bearer token, so it
 * can no longer authenticate anything.
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../bootstrap.php';
require_once __DIR__ . '/../auth_helpers.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    et_respond_error('Method not allowed.', 405);
}

et_require_auth($pdo);

$header = et_authorization_header();
preg_match('/^Bearer\s+(\S+)$/i', $header, $matches);
$tokenHash = hash('sha256', $matches[1]);

$pdo->prepare('DELETE FROM et_auth_tokens WHERE token_hash = :hash')->execute(['hash' => $tokenHash]);

et_respond_ok();
