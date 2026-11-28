-- Eagle Table database schema (DESIGN.md section 13.4).
--
-- Every table is prefixed `et_` per this project's CLAUDE.md convention,
-- in case this database ever shares a MySQL instance with other projects
-- on shared hosting. Every foreign key has an explicit, globally unique
-- name in the form `fk_<table>_<column>`, since InnoDB requires
-- constraint names to be unique across the whole database, not just per
-- table, and auto-generated numbered names from export tools collide on
-- import.
--
-- utf8mb4_unicode_ci rather than a newer collation: this project targets
-- DreamHost (MySQL) in production and Laragon (MariaDB) in development,
-- and utf8mb4_unicode_ci is supported everywhere, unlike the newer
-- utf8mb4_uca1400_ai_ci which needs MariaDB 11.4+.

SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS et_users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(32) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_et_users_username (username),
  UNIQUE KEY uq_et_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS et_auth_tokens (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL COMMENT 'SHA-256 hex of the bearer token; the token itself is never stored',
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_et_auth_tokens_token_hash (token_hash),
  KEY idx_et_auth_tokens_user_id (user_id),
  CONSTRAINT fk_et_auth_tokens_user_id FOREIGN KEY (user_id) REFERENCES et_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS et_login_attempts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ip VARCHAR(45) NOT NULL COMMENT 'IPv4 or IPv6',
  attempted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_et_login_attempts_ip_time (ip, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS et_unit_templates (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(32) NOT NULL COMMENT 'e.g. FR_LINE_INF',
  nation CHAR(2) NOT NULL,
  name VARCHAR(100) NOT NULL,
  type VARCHAR(16) NOT NULL,
  subtype VARCHAR(24) NOT NULL,
  definition JSON NOT NULL COMMENT 'The full ORBAT template, as orbat.json authors it',
  PRIMARY KEY (id),
  UNIQUE KEY uq_et_unit_templates_code (code),
  KEY idx_et_unit_templates_nation (nation)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS et_scenarios (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug VARCHAR(64) NOT NULL,
  name VARCHAR(100) NOT NULL,
  summary TEXT NULL,
  difficulty VARCHAR(16) NULL,
  turn_limit INT UNSIGNED NOT NULL,
  definition JSON NOT NULL COMMENT 'The full scenario definition: map, forces, objectives, victory, etc.',
  version INT UNSIGNED NOT NULL DEFAULT 1,
  active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_et_scenarios_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS et_games (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  scenario_id INT UNSIGNED NOT NULL,
  mode ENUM('pvp', 'pvc', 'hotseat') NOT NULL,
  status ENUM('waiting', 'active', 'finished', 'abandoned') NOT NULL DEFAULT 'waiting',
  invite_code CHAR(8) NOT NULL,
  side_a_user INT UNSIGNED NULL,
  side_b_user INT UNSIGNED NULL,
  ai_difficulty VARCHAR(12) NULL,
  seed_secret CHAR(64) NOT NULL COMMENT 'Never sent to clients',
  last_seq INT UNSIGNED NOT NULL DEFAULT 0,
  turn INT UNSIGNED NOT NULL DEFAULT 1,
  active_side CHAR(1) NOT NULL DEFAULT 'A',
  phase VARCHAR(16) NOT NULL DEFAULT 'rally',
  winner CHAR(1) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_et_games_invite_code (invite_code),
  KEY idx_et_games_status (status),
  CONSTRAINT fk_et_games_scenario_id FOREIGN KEY (scenario_id) REFERENCES et_scenarios (id),
  CONSTRAINT fk_et_games_side_a_user FOREIGN KEY (side_a_user) REFERENCES et_users (id) ON DELETE SET NULL,
  CONSTRAINT fk_et_games_side_b_user FOREIGN KEY (side_b_user) REFERENCES et_users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS et_game_actions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  game_id INT UNSIGNED NOT NULL,
  seq INT UNSIGNED NOT NULL,
  side CHAR(1) NOT NULL,
  type VARCHAR(24) NOT NULL,
  payload JSON NOT NULL,
  action_seed CHAR(64) NOT NULL,
  result_hash CHAR(16) NULL COMMENT 'Reported by the submitting client via ack.php',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_et_game_actions_game_seq (game_id, seq),
  CONSTRAINT fk_et_game_actions_game_id FOREIGN KEY (game_id) REFERENCES et_games (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS et_game_snapshots (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  game_id INT UNSIGNED NOT NULL,
  seq INT UNSIGNED NOT NULL,
  state JSON NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_et_game_snapshots_game_seq (game_id, seq),
  CONSTRAINT fk_et_game_snapshots_game_id FOREIGN KEY (game_id) REFERENCES et_games (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
