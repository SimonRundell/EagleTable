<?php

/**
 * Shared helpers for the games/* endpoints: loading a game and checking
 * the caller is actually one of its two sides, and the phase-gating
 * table the server uses to reject an action type the active phase
 * couldn't possibly allow (DESIGN.md section 13.6's "action type is
 * allowed in the current phase" check). This mirrors the engine's own
 * phase gating in `validateAction`, but deliberately only as much of it
 * as the server needs to referee ordering — the server does not
 * re-implement the rules themselves (section 13.6's trust model).
 */

const ET_ACTION_TYPES_BY_PHASE = [
    'rally' => ['END_PHASE'],
    'command' => ['END_PHASE'],
    'charge' => ['DECLARE_CHARGE', 'END_PHASE'],
    'movement' => ['MOVE', 'CHANGE_FORMATION', 'END_PHASE'],
    'fire' => ['FIRE', 'END_PHASE'],
    'melee' => ['END_PHASE'],
    'morale' => ['END_PHASE'],
    'end' => ['END_PHASE'],
];

/**
 * Loads a game by id and confirms the given user is one of its two
 * sides, responding with an error and exiting if not.
 *
 * @param array{id: int} $user
 * @return array{game: array<string, mixed>, mySide: 'A'|'B'}
 */
function et_load_game_for_user(PDO $pdo, int $gameId, array $user): array
{
    $stmt = $pdo->prepare('SELECT * FROM et_games WHERE id = :id LIMIT 1');
    $stmt->execute(['id' => $gameId]);
    $game = $stmt->fetch();

    if (!$game) {
        et_respond_error('Game not found.', 404);
    }

    if ((int) ($game['side_a_user'] ?? 0) === $user['id']) {
        $mySide = 'A';
    } elseif ((int) ($game['side_b_user'] ?? 0) === $user['id']) {
        $mySide = 'B';
    } else {
        et_respond_error('You are not a participant in this game.', 403);
    }

    return ['game' => $game, 'mySide' => $mySide];
}

/**
 * A random, human-typeable invite code (uppercase letters and digits,
 * excluding visually ambiguous characters).
 */
function et_generate_invite_code(): string
{
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $code = '';
    for ($i = 0; $i < 8; $i++) {
        $code .= $alphabet[random_int(0, strlen($alphabet) - 1)];
    }
    return $code;
}

/**
 * Shapes a raw `et_games` row into the camelCase JSON the frontend
 * expects, never including `seed_secret`.
 *
 * @param array<string, mixed> $game
 * @return array<string, mixed>
 */
function et_game_to_json(array $game): array
{
    return [
        'id' => (int) $game['id'],
        'scenarioId' => (int) $game['scenario_id'],
        'mode' => $game['mode'],
        'status' => $game['status'],
        'inviteCode' => $game['status'] === 'waiting' ? $game['invite_code'] : null,
        'sideAUser' => $game['side_a_user'] !== null ? (int) $game['side_a_user'] : null,
        'sideBUser' => $game['side_b_user'] !== null ? (int) $game['side_b_user'] : null,
        'aiDifficulty' => $game['ai_difficulty'],
        'lastSeq' => (int) $game['last_seq'],
        'turn' => (int) $game['turn'],
        'activeSide' => $game['active_side'],
        'phase' => $game['phase'],
        'winner' => $game['winner'],
        'createdAt' => $game['created_at'],
        'updatedAt' => $game['updated_at'],
    ];
}
