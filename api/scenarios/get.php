<?php

/**
 * GET /api/scenarios/get.php?id= — a scenario's full definition (map,
 * forces, objectives, victory, etc.), exactly as the engine's
 * `createGame` expects it.
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    et_respond_error('Method not allowed.', 405);
}

$id = (int) ($_GET['id'] ?? 0);
if ($id <= 0) {
    et_respond_error('A scenario id is required.');
}

$stmt = $pdo->prepare('SELECT id, slug, name, definition FROM et_scenarios WHERE id = :id AND active = 1 LIMIT 1');
$stmt->execute(['id' => $id]);
$row = $stmt->fetch();

if (!$row) {
    et_respond_error('Scenario not found.', 404);
}

$definition = json_decode($row['definition'], true);
et_respond_ok(['scenario' => [
    'id' => (int) $row['id'],
    'slug' => $row['slug'],
    'name' => $row['name'],
    ...$definition,
]]);
