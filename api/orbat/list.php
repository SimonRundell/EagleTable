<?php

/**
 * GET /api/orbat/list.php?nation= — unit templates, optionally filtered
 * to one nation.
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    et_respond_error('Method not allowed.', 405);
}

$nation = isset($_GET['nation']) ? strtoupper((string) $_GET['nation']) : null;

if ($nation !== null) {
    $stmt = $pdo->prepare('SELECT code, definition FROM et_unit_templates WHERE nation = :nation ORDER BY code');
    $stmt->execute(['nation' => $nation]);
    $rows = $stmt->fetchAll();
} else {
    $rows = $pdo->query('SELECT code, definition FROM et_unit_templates ORDER BY nation, code')->fetchAll();
}

$templates = array_map(static fn (array $row): array => json_decode($row['definition'], true), $rows);
et_respond_ok(['templates' => $templates]);
