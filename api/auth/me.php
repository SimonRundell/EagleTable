<?php

/**
 * GET /api/auth/me.php — the current authenticated user.
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../bootstrap.php';
require_once __DIR__ . '/../auth_helpers.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    et_respond_error('Method not allowed.', 405);
}

$user = et_require_auth($pdo);
et_respond_ok(['user' => $user]);
