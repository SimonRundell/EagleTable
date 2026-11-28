<?php

/**
 * Loads `.config.json` (DESIGN.md section 14.1) and returns it as an
 * associative array. Checked one level above the web root first (where
 * DESIGN.md section 14.2 recommends placing it on shared hosting, out of
 * the browser's reach entirely), falling back to the project root for
 * local development under Laragon, where the project folder is both the
 * web root and the repo root.
 *
 * Never requested by the browser directly either way: the root
 * `.htaccess` denies `.config.json` by name, and this file lives outside
 * any URL-routable response path.
 *
 * Exposed as a function (cached in a static) rather than a plain
 * `return`-the-array file: every endpoint chains several files together
 * with `require_once`, and PHP's `require_once` only returns the
 * included file's value on the *first* inclusion — every later
 * `require_once` of the same resolved path just returns `true`. Calling
 * `et_config()` instead means the second and third caller in the same
 * request still get the real array, not `true`.
 *
 * @return array<string, mixed>
 */
function et_config(): array
{
    static $config = null;
    if ($config !== null) {
        return $config;
    }

    $candidates = [
        dirname(__DIR__, 2) . '/.config.json',
        dirname(__DIR__) . '/.config.json',
    ];

    foreach ($candidates as $path) {
        if (is_file($path)) {
            $decoded = json_decode(file_get_contents($path), true);
            if (is_array($decoded)) {
                $config = $decoded;
                return $config;
            }
        }
    }

    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'ok' => false,
        'error' => 'Server configuration is missing. Copy .config.example.json to .config.json and fill in real values.',
    ]);
    exit();
}
