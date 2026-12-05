import { initAdminPage, adminFetch, escapeHtml } from './admin-common.js';
import { renderLineChart } from './admin-chart.js';

function fmtDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m`;
  return `${seconds}s`;
}

function fmtNumber(n) {
  return n.toLocaleString();
}

// "▲ 12%" / "▼ 8%" / "— flat", or nothing at all when there's no meaningful
// prior-period baseline (e.g. yesterday was 0 — a % change against zero is
// either infinite or meaningless, not a real signal).
function deltaHTML(current, previous) {
  if (!previous) return '';
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return `<span class="stat-delta stat-delta-flat">— flat</span>`;
  const up = pct > 0;
  return `<span class="stat-delta ${up ? 'stat-delta-up' : 'stat-delta-down'}">${up ? '▲' : '▼'} ${Math.abs(pct)}%</span>`;
}

function statCardHTML({ icon, n, l, delta = '' }) {
  return `
    <div class="stat-card has-icon">
      <div class="stat-icon">${icon}</div>
      <div class="stat-body">
        <div class="n">${escapeHtml(n)}</div>
        <div class="l">${escapeHtml(l)}</div>
      </div>
      ${delta}
    </div>`;
}

async function loadAnalytics() {
  const realGrid = document.getElementById('real-grid');
  const accountsGrid = document.getElementById('accounts-grid');
  const grid = document.getElementById('stat-grid');
  const engagementGrid = document.getElementById('engagement-grid');
  try {
    const d = await adminFetch('/analytics');
    const r = d.real;

    realGrid.innerHTML = [
      statCardHTML({ icon: '🧑', n: fmtNumber(r.today), l: 'Real visitors today', delta: deltaHTML(r.today, r.yesterday) }),
      statCardHTML({ icon: '📅', n: fmtNumber(r.last7d), l: 'Real visitors (7 days)' }),
      statCardHTML({ icon: '🗓️', n: fmtNumber(r.last30d), l: 'Real visitors (30 days)' }),
      statCardHTML({ icon: '🔁', n: `${fmtNumber(r.newToday)} / ${fmtNumber(r.returningToday)}`, l: 'New / returning today' }),
    ].join('');

    accountsGrid.innerHTML = [
      statCardHTML({ icon: '👤', n: fmtNumber(d.accounts.total), l: 'Accounts (all time)' }),
      statCardHTML({ icon: '✨', n: fmtNumber(d.accounts.last7d), l: 'New accounts (7 days)' }),
      statCardHTML({ icon: '🆕', n: fmtNumber(d.accounts.today), l: 'New accounts today' }),
    ].join('');

    engagementGrid.innerHTML = [
      statCardHTML({
        icon: '⏱️',
        n: fmtDuration(d.watchTimeSeconds.today),
        l: 'Watch time today',
        delta: deltaHTML(d.watchTimeSeconds.today, d.watchTimeSeconds.yesterday),
      }),
      statCardHTML({ icon: '📈', n: fmtDuration(d.watchTimeSeconds.last7d), l: 'Watch time (7 days)' }),
      statCardHTML({ icon: '🗓️', n: fmtDuration(d.watchTimeSeconds.last30d), l: 'Watch time (30 days)' }),
      statCardHTML({ icon: '▶️', n: `${fmtNumber(r.watchersToday)} / ${fmtNumber(r.watchers30d)}`, l: 'People who watched (today / 30 days)' }),
    ].join('');

    grid.innerHTML = [
      statCardHTML({ icon: '👥', n: fmtNumber(d.dau), l: 'All sessions today', delta: deltaHTML(d.dau, d.dauYesterday) }),
      statCardHTML({ icon: '📅', n: fmtNumber(d.mau), l: 'All sessions (30 days)' }),
      statCardHTML({ icon: '✨', n: fmtNumber(d.newToday), l: 'New sessions today' }),
      statCardHTML({ icon: '🔁', n: fmtNumber(d.returningToday), l: 'Returning sessions today' }),
    ].join('');

    renderLineChart(
      document.getElementById('real-chart'),
      r.trend.map((row) => ({ date: row.activity_date, c: row.c }))
    );
    // Bug fix: this used to drop `activity_date` entirely (only `c` was
    // passed through), so the chart had no way to label its axis or show
    // which day a point belonged to — every point looked identical besides
    // its height.
    renderLineChart(
      document.getElementById('dau-chart'),
      d.dauTrend.map((row) => ({ date: row.activity_date, c: row.c }))
    );
  } catch (err) {
    realGrid.innerHTML = `<div class="admin-empty">Couldn't load analytics: ${escapeHtml(err.message)}</div>`;
    for (const el of [accountsGrid, grid, engagementGrid]) if (el) el.innerHTML = '';
  }
}

initAdminPage(loadAnalytics);
