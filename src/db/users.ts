import { User } from 'grammy/types';
import { normalizePersianText } from './sanitize';

export type SeenVia = 'message' | 'inline' | 'callback';

/**
 * Records a user interaction. last_seen_at is refreshed at most once an hour
 * per user so inline typing does not turn into a D1 write per keystroke;
 * interaction_count still increments on every tracked interaction.
 * Failures are swallowed by the caller: tracking must never break the bot.
 */
export async function trackUser(db: D1Database, user: User, via: SeenVia): Promise<void> {
  await db
    .prepare(
      `INSERT INTO users (
         user_id, username, first_name, last_name, language_code,
         first_seen_at, first_seen_via, last_seen_at, interaction_count
       ) VALUES (?, ?, ?, ?, ?, datetime('now'), ?, datetime('now'), 1)
       ON CONFLICT(user_id) DO UPDATE SET
         username = excluded.username,
         first_name = excluded.first_name,
         last_name = excluded.last_name,
         language_code = excluded.language_code,
         first_seen_at = COALESCE(users.first_seen_at, excluded.first_seen_at),
         interaction_count = users.interaction_count + 1,
         last_seen_at = CASE
           WHEN users.last_seen_at IS NULL
             OR users.last_seen_at < datetime('now', '-1 hour')
           THEN datetime('now') ELSE users.last_seen_at END,
         updated_at = datetime('now')`
    )
    .bind(
      user.id,
      user.username ?? null,
      user.first_name ?? null,
      user.last_name ?? null,
      user.language_code ?? null,
      via
    )
    .run();
}

/** Logs one inline search (first page only, non-empty query). */
export async function logSearch(
  db: D1Database,
  userId: number | null,
  query: string,
  resultCount: number
): Promise<void> {
  const trimmed = query.trim();
  if (!trimmed) return;
  await db
    .prepare(
      `INSERT INTO search_log (user_id, query, normalized_query, result_count)
       VALUES (?, ?, ?, ?)`
    )
    .bind(userId, trimmed, normalizePersianText(trimmed), resultCount)
    .run();
}

/** A chosen inline result is the closest thing to a real "view"/send. */
export async function recordChosenGif(db: D1Database, gifId: number): Promise<void> {
  await db
    .prepare(`UPDATE gifs SET views = views + 1, updated_at = datetime('now') WHERE id = ?`)
    .bind(gifId)
    .run();
}

export interface BotStats {
  total_users: number;
  new_24h: number;
  new_7d: number;
  new_30d: number;
  active_24h: number;
  active_7d: number;
  active_30d: number;
  blocked_users: number;
  total_gifs: number;
  active_gifs: number;
  pending_gifs: number;
  searches_24h: number;
  searches_7d: number;
  zero_result_7d: number;
  total_views: number;
}

export async function getBotStats(db: D1Database): Promise<BotStats> {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM users) AS total_users,
         (SELECT COUNT(*) FROM users WHERE first_seen_at >= datetime('now','-1 day')) AS new_24h,
         (SELECT COUNT(*) FROM users WHERE first_seen_at >= datetime('now','-7 days')) AS new_7d,
         (SELECT COUNT(*) FROM users WHERE first_seen_at >= datetime('now','-30 days')) AS new_30d,
         (SELECT COUNT(*) FROM users WHERE last_seen_at >= datetime('now','-1 day')) AS active_24h,
         (SELECT COUNT(*) FROM users WHERE last_seen_at >= datetime('now','-7 days')) AS active_7d,
         (SELECT COUNT(*) FROM users WHERE last_seen_at >= datetime('now','-30 days')) AS active_30d,
         (SELECT COUNT(*) FROM users WHERE is_blocked = 1) AS blocked_users,
         (SELECT COUNT(*) FROM gifs) AS total_gifs,
         (SELECT COUNT(*) FROM gifs WHERE status = 'active') AS active_gifs,
         (SELECT COUNT(*) FROM gifs WHERE status = 'pending_review') AS pending_gifs,
         (SELECT COUNT(*) FROM search_log WHERE created_at >= datetime('now','-1 day')) AS searches_24h,
         (SELECT COUNT(*) FROM search_log WHERE created_at >= datetime('now','-7 days')) AS searches_7d,
         (SELECT COUNT(*) FROM search_log WHERE result_count = 0 AND created_at >= datetime('now','-7 days')) AS zero_result_7d,
         (SELECT COALESCE(SUM(views),0) FROM gifs) AS total_views`
    )
    .first<BotStats>();
  return row as BotStats;
}

export async function getTopZeroResultQueries(
  db: D1Database,
  limit = 10
): Promise<Array<{ normalized_query: string; n: number }>> {
  const { results } = await db
    .prepare(
      `SELECT normalized_query, COUNT(*) AS n FROM search_log
       WHERE result_count = 0 AND created_at >= datetime('now','-30 days')
       GROUP BY normalized_query ORDER BY n DESC LIMIT ?`
    )
    .bind(limit)
    .all<{ normalized_query: string; n: number }>();
  return results ?? [];
}
