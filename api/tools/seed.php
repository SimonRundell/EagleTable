<?php

/**
 * CLI-only: loads `src/data/orbat.json` into `et_unit_templates` and
 * every `src/data/scenarios/*.json` into `et_scenarios` (DESIGN.md
 * section 13.1). Safe to re-run — every row is upserted by its natural
 * key (template `code`, scenario `slug`), so re-seeding after an edit to
 * either data file just updates the existing rows.
 *
 * Usage: `php api/tools/seed.php [path-to-src/data]`
 * Defaults to this project's own `src/data`.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('This script is for the command line only.');
}

require_once __DIR__ . '/../config.php';

$db = et_config()['db'] ?? [];
$pdo = new PDO(
    "mysql:host={$db['host']};dbname={$db['name']};charset={$db['charset']}",
    $db['user'] ?? '',
    $db['pass'] ?? '',
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION],
);

$dataDir = $argv[1] ?? dirname(__DIR__, 2) . '/src/data';

$orbat = json_decode(file_get_contents($dataDir . '/orbat.json'), true);
$insertTemplate = $pdo->prepare(
    'INSERT INTO et_unit_templates (code, nation, name, type, subtype, definition)
     VALUES (:code, :nation, :name, :type, :subtype, :definition)
     ON DUPLICATE KEY UPDATE
       nation = VALUES(nation), name = VALUES(name), type = VALUES(type),
       subtype = VALUES(subtype), definition = VALUES(definition)',
);
foreach ($orbat as $template) {
    $insertTemplate->execute([
        'code' => $template['code'],
        'nation' => $template['nation'],
        'name' => $template['name'],
        'type' => $template['type'],
        'subtype' => $template['subtype'],
        'definition' => json_encode($template),
    ]);
}
echo 'Seeded ' . count($orbat) . " unit templates.\n";

$scenarioFiles = glob($dataDir . '/scenarios/*.json');
$insertScenario = $pdo->prepare(
    'INSERT INTO et_scenarios (slug, name, summary, difficulty, turn_limit, definition, version, active)
     VALUES (:slug, :name, :summary, :difficulty, :turn_limit, :definition, 1, 1)
     ON DUPLICATE KEY UPDATE
       name = VALUES(name), summary = VALUES(summary), difficulty = VALUES(difficulty),
       turn_limit = VALUES(turn_limit), definition = VALUES(definition)',
);
foreach ($scenarioFiles as $file) {
    $scenario = json_decode(file_get_contents($file), true);
    $insertScenario->execute([
        'slug' => $scenario['slug'],
        'name' => $scenario['name'],
        'summary' => $scenario['summary'] ?? null,
        'difficulty' => $scenario['difficulty'] ?? null,
        'turn_limit' => $scenario['turnLimit'],
        'definition' => json_encode($scenario),
    ]);
    echo "Seeded scenario: {$scenario['name']} ({$scenario['slug']})\n";
}

echo "Done.\n";
