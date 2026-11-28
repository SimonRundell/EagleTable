<?php

/**
 * A single shared PDO connection, built from `.config.json`'s `db`
 * block. Every endpoint includes this after `cors.php`. Always
 * exceptions-on-error and always prepared statements at the call site —
 * this file just hands back the connection, it doesn't run any queries
 * itself.
 */

require_once __DIR__ . '/config.php';
$dbConfig = et_config()['db'] ?? [];

$host = $dbConfig['host'] ?? '127.0.0.1';
$name = $dbConfig['name'] ?? '';
$charset = $dbConfig['charset'] ?? 'utf8mb4';
$dsn = "mysql:host={$host};dbname={$name};charset={$charset}";

try {
    $pdo = new PDO($dsn, $dbConfig['user'] ?? '', $dbConfig['pass'] ?? '', [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Database connection failed.']);
    exit();
}
