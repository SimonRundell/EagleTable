<?php

/**
 * GET /api/scenarios/list.php — every active scenario, summary only (not
 * the full `definition` blob; use get.php for that).
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    et_respond_error('Method not allowed.', 405);
}

$rows = $pdo->query(
    'SELECT id, slug, name, summary, difficulty, turn_limit FROM et_scenarios WHERE active = 1 ORDER BY name',
)->fetchAll();

$scenarios = array_map(static fn (array $row): array => [
    'id' => (int) $row['id'],
    'slug' => $row['slug'],
    'name' => $row['name'],
    'summary' => $row['summary'],
    'difficulty' => $row['difficulty'],
    'turnLimit' => (int) $row['turn_limit'],
], $rows);

et_respond_ok(['scenarios' => $scenarios]);
