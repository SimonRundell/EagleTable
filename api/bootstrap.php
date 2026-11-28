<?php

/**
 * Small helpers every endpoint shares: reading and size-capping the JSON
 * request body, sending a consistently-shaped JSON response, and turning
 * any uncaught error into a clean `{ok: false, error}` response instead
 * of a raw PHP error page (which would leak paths and break the
 * frontend's expectation of always getting JSON back).
 */

require_once __DIR__ . '/config.php';

set_exception_handler(function (Throwable $e): void {
    error_log('Eagle Table API error: ' . $e->getMessage());
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'error' => 'Internal server error.']);
    exit();
});

/**
 * Reads the JSON request body, rejecting anything over the configured
 * size limit (`.config.json`'s `maxJsonBytes`, default 64KB) or that
 * isn't a JSON object.
 *
 * @return array<string, mixed>
 */
function et_json_input(): array
{
    $maxBytes = et_config()['maxJsonBytes'] ?? 65536;
    $raw = file_get_contents('php://input', false, null, 0, $maxBytes + 1);

    if ($raw === false || $raw === '') {
        return [];
    }
    if (strlen($raw) > $maxBytes) {
        et_respond_error('Request body too large.', 413);
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        et_respond_error('Request body must be a JSON object.', 400);
    }
    return $decoded;
}

/**
 * Sends `{ok: true, ...data}` and ends the request.
 *
 * @param array<string, mixed> $data
 * @return never
 */
function et_respond_ok(array $data = [], int $status = 200): never
{
    http_response_code($status);
    echo json_encode(['ok' => true, ...$data]);
    exit();
}

/**
 * Sends `{ok: false, error}` and ends the request.
 *
 * @return never
 */
function et_respond_error(string $message, int $status = 400): never
{
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $message]);
    exit();
}
