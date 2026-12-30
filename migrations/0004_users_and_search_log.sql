-- Persian GIF bot: users + inline search log
-- Prepared 2026-12-30. Review before applying to persian-gif-db.
-- Apply only after a D1 backup/export and with the Worker code change ready.

CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY,
    username TEXT,
    first_name TEXT,
    last_name TEXT,
    language_code TEXT,
    first_seen_at DATETIME,
    first_seen_via TEXT CHECK (first_seen_via IN ('message', 'inline', 'callback', 'backfill')),
    first_seen_estimated INTEGER NOT NULL DEFAULT 0,
    last_seen_at DATETIME,
    interaction_count INTEGER NOT NULL DEFAULT 0,
    is_blocked INTEGER NOT NULL DEFAULT 0,
    blocked_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_last_seen ON users(last_seen_at);
CREATE INDEX IF NOT EXISTS idx_users_first_seen ON users(first_seen_at);

CREATE TABLE IF NOT EXISTS search_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    query TEXT NOT NULL,
    normalized_query TEXT NOT NULL,
    result_count INTEGER NOT NULL DEFAULT 0,
    chosen_gif_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_search_log_created ON search_log(created_at);
CREATE INDEX IF NOT EXISTS idx_search_log_query ON search_log(normalized_query);
CREATE INDEX IF NOT EXISTS idx_search_log_zero ON search_log(result_count, created_at);

-- Backfill the already-known IDs. first_seen_at stays NULL because the exact
-- first visit is unknown; first_seen_estimated marks these rows.
INSERT OR IGNORE INTO users (user_id, username, first_seen_via, first_seen_estimated)
SELECT submitted_by, MAX(submitted_by_username), 'backfill', 1
FROM gifs WHERE submitted_by IS NOT NULL GROUP BY submitted_by;

INSERT OR IGNORE INTO users (user_id, username, first_seen_via, first_seen_estimated)
SELECT reviewed_by, MAX(reviewed_by_username), 'backfill', 1
FROM gifs WHERE reviewed_by IS NOT NULL GROUP BY reviewed_by;

INSERT OR IGNORE INTO users (user_id, username, first_seen_via, first_seen_estimated)
SELECT actor_id, MAX(actor_username), 'backfill', 1
FROM gif_audit_log WHERE actor_id IS NOT NULL GROUP BY actor_id;

INSERT OR IGNORE INTO users (user_id, username, first_seen_via, first_seen_estimated)
SELECT user_id, username, 'backfill', 1 FROM bot_admins;

INSERT OR IGNORE INTO users (user_id, first_seen_via, first_seen_estimated)
SELECT DISTINCT user_id, 'backfill', 1 FROM user_sessions;

INSERT OR IGNORE INTO users (user_id, first_seen_via, first_seen_estimated)
SELECT DISTINCT user_id, 'backfill', 1 FROM admin_sessions;

INSERT OR IGNORE INTO users (user_id, first_seen_via, first_seen_estimated, is_blocked)
SELECT DISTINCT user_id, 'backfill', 1, 1 FROM banned_users;
