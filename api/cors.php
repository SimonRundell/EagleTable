<?php

/**
 * Shared CORS handling, included first by every endpoint (CLAUDE.md's
 * project conventions). Reflects back any localhost origin on any port,
 * so Vite's dev server is accepted regardless of which port it landed
 * on, plus whatever production origins `.config.json` lists. Never
 * written inline in an endpoint.
 */

require_once __DIR__ . '/config.php';
$config = et_config();

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$isLocalhost = (bool) preg_match('#^https?://(localhost|127\.0\.0\.1)(:\d+)?$#i', $origin);
$allowedOrigins = $config['allowedOrigins'] ?? [];

if ($origin !== '' && ($isLocalhost || in_array($origin, $allowedOrigins, true))) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
}

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Authorization, Content-Type');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit();
}
