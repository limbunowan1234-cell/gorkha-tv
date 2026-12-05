import { json } from '../../../../shared/http.js';
import { todayKey } from '../../../../shared/db.js';

// Gated by functions/api/admin/_middleware.js, no changes needed there.
// "Active sessions" is treated as the same number as DAU — there's no cheap
// way to track literal real-time presence with a day-bucketed table without
// a raw heartbeat/event log, which this codebase deliberately avoids
// elsewhere (see shared/schema.sql's day-bucketed-counter convention).

function daysAgo(n) {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function onRequestGet(context) {
  const { env } = context;
  const db = env.DB;
  const today = todayKey();
  const monthAgo = daysAgo(29);
  const weekAgo = daysAgo(6);

  const yesterday = daysAgo(1);

  const [dauRow, dauYesterdayRow, mauRow, newTodayRow, trend, watchToday, watchYesterday, watch7d, watch30d] = await Promise.all([
    db.prepare(`SELECT COUNT(DISTINCT session_key) AS c FROM session_activity_daily WHERE activity_date = ?`).bind(today).first(),
    // Yesterday's DAU, purely so the frontend can show a "vs yesterday"
    // delta pill on the headline number — the single most common thing a
    // "professional" analytics dashboard shows next to its top-line metric.
    db.prepare(`SELECT COUNT(DISTINCT session_key) AS c FROM session_activity_daily WHERE activity_date = ?`).bind(yesterday).first(),
    db.prepare(`SELECT COUNT(DISTINCT session_key) AS c FROM session_activity_daily WHERE activity_date >= ?`).bind(monthAgo).first(),
    db.prepare(`SELECT COUNT(*) AS c FROM session_first_seen WHERE first_seen_date = ?`).bind(today).first(),
    db
      .prepare(`SELECT activity_date, COUNT(DISTINCT session_key) AS c FROM session_activity_daily WHERE activity_date >= ? GROUP BY activity_date ORDER BY activity_date`)
      .bind(monthAgo)
      .all(),
    db.prepare(`SELECT COALESCE(SUM(seconds_watched),0) AS s FROM watch_time_daily WHERE watch_date = ?`).bind(today).first(),
    db.prepare(`SELECT COALESCE(SUM(seconds_watched),0) AS s FROM watch_time_daily WHERE watch_date = ?`).bind(yesterday).first(),
    db.prepare(`SELECT COALESCE(SUM(seconds_watched),0) AS s FROM watch_time_daily WHERE watch_date >= ?`).bind(weekAgo).first(),
    db.prepare(`SELECT COALESCE(SUM(seconds_watched),0) AS s FROM watch_time_daily WHERE watch_date >= ?`).bind(monthAgo).first(),
  ]);

  // "Real visitors": a session that looked at 2+ pages that day, came back
  // from an earlier day, or watched something. Crawlers keep no cookies, so
  // every page they render is a brand-new one-page session that never
  // returns, which this leaves out. It also cleans up the days recorded
  // before js/auth.js and functions/api/track/ping.js started filtering
  // bots out at the source.
  const REAL = `(a.page_views >= 2
      OR f.first_seen_date < a.activity_date
      OR EXISTS (SELECT 1 FROM watch_time_daily w WHERE w.session_key = a.session_key AND w.watch_date = a.activity_date AND w.seconds_watched > 0))`;
  const realFrom = `FROM session_activity_daily a LEFT JOIN session_first_seen f ON f.session_key = a.session_key`;

  const [realToday, realYesterday, real7d, real30d, realTrend, newRealToday, watchersToday, watchers30d, accounts, accounts7d, accountsToday] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS c ${realFrom} WHERE a.activity_date = ? AND ${REAL}`).bind(today).first(),
    db.prepare(`SELECT COUNT(*) AS c ${realFrom} WHERE a.activity_date = ? AND ${REAL}`).bind(yesterday).first(),
    db.prepare(`SELECT COUNT(DISTINCT a.session_key) AS c ${realFrom} WHERE a.activity_date >= ? AND ${REAL}`).bind(weekAgo).first(),
    db.prepare(`SELECT COUNT(DISTINCT a.session_key) AS c ${realFrom} WHERE a.activity_date >= ? AND ${REAL}`).bind(monthAgo).first(),
    db.prepare(`SELECT a.activity_date, COUNT(*) AS c ${realFrom} WHERE a.activity_date >= ? AND ${REAL} GROUP BY a.activity_date ORDER BY a.activity_date`).bind(monthAgo).all(),
    db.prepare(`SELECT COUNT(*) AS c ${realFrom} WHERE a.activity_date = ? AND f.first_seen_date = ? AND ${REAL}`).bind(today, today).first(),
    db.prepare(`SELECT COUNT(DISTINCT session_key) AS c FROM watch_time_daily WHERE watch_date = ? AND seconds_watched > 0`).bind(today).first(),
    db.prepare(`SELECT COUNT(DISTINCT session_key) AS c FROM watch_time_daily WHERE watch_date >= ? AND seconds_watched > 0`).bind(monthAgo).first(),
    db.prepare(`SELECT COUNT(*) AS c FROM users`).first(),
    db.prepare(`SELECT COUNT(*) AS c FROM users WHERE created_at >= ?`).bind(weekAgo).first(),
    db.prepare(`SELECT COUNT(*) AS c FROM users WHERE created_at >= ?`).bind(today).first(),
  ]);

  const dau = dauRow.c;
  const newToday = newTodayRow.c;

  // Business-facing, admin-only — never cached.
  return json(
    {
      dau,
      dauYesterday: dauYesterdayRow.c,
      mau: mauRow.c,
      newToday,
      returningToday: Math.max(0, dau - newToday),
      watchTimeSeconds: { today: watchToday.s, yesterday: watchYesterday.s, last7d: watch7d.s, last30d: watch30d.s },
      dauTrend: trend.results,
      real: {
        today: realToday.c,
        yesterday: realYesterday.c,
        last7d: real7d.c,
        last30d: real30d.c,
        newToday: newRealToday.c,
        returningToday: Math.max(0, realToday.c - newRealToday.c),
        watchersToday: watchersToday.c,
        watchers30d: watchers30d.c,
        trend: realTrend.results,
      },
      accounts: { total: accounts.c, last7d: accounts7d.c, today: accountsToday.c },
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
