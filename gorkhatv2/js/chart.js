import { apiFetch, ytThumb, watchUrl, formatViews, escapeHtml, creatorUrl, formatCount } from './api.js';
import { initAuthNav } from './auth.js';
import { setQueue } from './queue.js';

let chartItems = [];
// Sitewide default --red (css/style.css's :root) — the chart page has no
// theme of its own, but a genre/watch page arriving via the router (see
// js/router.js) may have left --red overridden on <html>, which the
// #page-content swap never resets by itself. Duplicated per-file constant,
// same convention as BEATS_COLOR elsewhere.
const DEFAULT_RED = '#FF6FAE'; // SWARA pink — this chart is SWARA's page (css/aurora.css)

async function init() {
  document.documentElement.style.setProperty('--red', DEFAULT_RED);
  document.documentElement.dataset.brand = 'swara'; // this page is SWARA's own Top 100 Hills Hits chart
  document.documentElement.style.setProperty('--terrace-pattern', 'url(/patterns/swara-terrace-pattern.svg)');
  initAuthNav();
  const list = document.getElementById('chart-list');
  try {
    const { chart } = await apiFetch('/chart');
    if (!chart.length) {
      list.innerHTML = `<div class="empty"><div class="empty-icon">🎵</div><h3>No chart data yet</h3><p>Check back once more music has synced.</p></div>`;
    } else {
      chartItems = chart;
      list.innerHTML = chart.map((v, i) => chartRowHTML(v, i + 1)).join('');
    }
  } catch (err) {
    list.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><h3>Couldn't load the chart</h3><p>${escapeHtml(err.message)}</p></div>`;
  }
  // After the chart list replaces its loader, so a ?view=artists jump
  // scrolls against the final layout rather than one that shifts under it.
  loadTopArtists();
}

// Real <a href> (works with no JS, middle-click, share links, etc.) — the
// queue is seeded by a plain click listener that runs synchronously before
// the browser's own navigation, same trick used sitewide for "real link
// first, JS enhancement on top" rather than intercepting the click.
document.getElementById('chart-list')?.addEventListener('click', (e) => {
  const row = e.target.closest('.chart-row');
  if (!row) return;
  const index = Number(row.dataset.index);
  if (Number.isInteger(index)) setQueue(chartItems, index);
});

function chartRowHTML(v, rank) {
  const thumb = ytThumb(v);
  return `
    <a class="chart-row" href="${watchUrl(v, { autoplay: true })}" data-index="${rank - 1}">
      <div class="chart-rank">${rank}</div>
      <div class="chart-thumb"><img src="${escapeHtml(thumb)}" loading="lazy" alt="" onerror="this.src='https://img.youtube.com/vi/${escapeHtml(v.youtube_video_id)}/default.jpg'"></div>
      <div class="chart-info">
        <div class="chart-row-title">${escapeHtml(v.title)}</div>
        <div class="chart-row-sub">${v.channel_name ? `<span class="chart-row-artist">${escapeHtml(v.channel_name)}</span>` : ''}${v.channel_name && v.view_count ? ' · ' : ''}${v.view_count ? escapeHtml(formatViews(v.view_count)) : ''}</div>
      </div>
    </a>`;
}

// Top 20 Artists (moved from the SWARA page) — ranked by total engagement across each artist's whole
// music catalog (see /api/top-artists), not just their single best song.
async function loadTopArtists() {
  const section = document.getElementById('top-artists');
  const list = document.getElementById('chart-artists-list');
  try {
    const { artists } = await apiFetch('/top-artists');
    if (!artists || !artists.length) return; // stays hidden — nothing to show yet
    section.style.display = '';
    list.innerHTML = artists.map((a, i) => artistRowHTML(a, i + 1)).join('');
    // SWARA's "Top Artists" tab links here with ?view=artists.
    if (new URLSearchParams(window.location.search).get('view') === 'artists') {
      // Web fonts swapping in after the scroll would shift the layout above.
      await document.fonts?.ready;
      section.scrollIntoView({ block: 'start' });
    }
  } catch (err) {
    // Bonus section, same as the region rows below — fail silently.
  }
}

function artistRowHTML(a, rank) {
  const stats = [`${formatCount(a.video_count)} songs`, a.total_engagement ? `${formatCount(a.total_engagement)} engagement` : null]
    .filter(Boolean)
    .join(' · ');
  return `
    <a class="artist-row" href="${creatorUrl(a)}">
      <div class="artist-rank">${rank}</div>
      <img class="artist-avatar" src="${escapeHtml(a.thumbnail_url || '')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
      <div class="artist-info">
        <div class="artist-name">${escapeHtml(a.channel_name || '')}</div>
        <div class="artist-stats">${escapeHtml(stats)}</div>
      </div>
    </a>`;
}

init();
