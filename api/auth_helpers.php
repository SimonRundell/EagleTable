<?php

/**
 * Bearer token authentication. The client sends `Authorization: Bearer
 * <token>` (DESIGN.md section 13.3); only the token's SHA-256 hash is
 * ever stored, so a leaked database dump doesn't hand out live
 * sessions.
 */

/**
 * The raw `Authorization` header value, however this particular server
 * handed it over. Apache does not pass it through to
 * `$_SERVER['HTTP_AUTHORIZATION']` by default (a long-standing PHP/Apache
 * quirk around header stripping); it shows up as
 * `REDIRECT_HTTP_AUTHORIZATION` once this project's own `.htaccess`
 * rewrite has touched the request, or is only reachable via
 * `apache_request_headers()` under mod_php. Checked in that order.
 */
function et_authorization_header(): string
{
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        return $_SERVER['HTTP_AUTHORIZATION'];
    }
    if (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        return $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    }
    if (function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        foreach ($headers as $name => $value) {
            if (strcasecmp($name, 'Authorization') === 0) {
                return $value;
            }
        }
    }
    return '';
}

/**
 * The authenticated user for this request, or null if there isn't one
 * (no header, unknown token, or an expired one).
 *
 * @return array{id: int, username: string, email: string}|null
 */
function et_current_user(PDO $pdo): ?array
{
    $header = et_authorization_header();
    if (!preg_match('/^Bearer\s+(\S+)$/i', $header, $matches)) {
        return null;
    }
    $tokenHash = hash('sha256', $matches[1]);

    $stmt = $pdo->prepare(
        'SELECT u.id, u.username, u.email
         FROM et_auth_tokens t
         JOIN et_users u ON u.id = t.user_id
         WHERE t.token_hash = :hash AND t.expires_at > NOW()
         LIMIT 1',
    );
    $stmt->execute(['hash' => $tokenHash]);
    $user = $stmt->fetch();
    return $user ?: null;
}

/**
 * The authenticated user for this request, or a 401 response if there
 * isn't one.
 *
 * @return array{id: int, username: string, email: string}
 */
function et_require_auth(PDO $pdo): array
{
    $user = et_current_user($pdo);
    if ($user === null) {
        et_respond_error('Authentication required.', 401);
    }
    return $user;
}
