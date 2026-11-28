<?php

/**
 * GET /api/orbat/get.php?code= — a single unit template by its code
 * (e.g. `FR_LINE_INF`).
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    et_respond_error('Method not allowed.', 405);
}

$code = strtoupper(trim((string) ($_GET['code'] ?? '')));
if ($code === '') {
    et_respond_error('A template code is required.');
}

$stmt = $pdo->prepare('SELECT definition FROM et_unit_templates WHERE code = :code LIMIT 1');
$stmt->execute(['code' => $code]);
$row = $stmt->fetch();

if (!$row) {
    et_respond_error('Unit template not found.', 404);
}

et_respond_ok(['template' => json_decode($row['definition'], true)]);
