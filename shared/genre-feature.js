// Server-side first frame of a division page's featured box (CHIMAL's
// rotating hero, KHABAR's lead story, SWARA's #1 song). functions/genre/
// [slug].js writes it into the HTML, so the box's picture and title paint
// without waiting for the page's scripts and data requests. It picks the
// same first video as gorkhatv2/js/genre.js + productFeatures.js, from the
// same API responses (shared through the edge cache), and uses the same
// markup; once the data arrives the page's script replaces it with the
// interactive version exactly as before.
import { onRequestGet as genreApi } from '../functions/api/genre/[category].js';
import { onRequestGet as chartApi } from '../functions/api/chart.js';
import { icon } from '../gorkhatv2/js/icons.js';

const CATEGORY_LABEL = { movies: 'Movies', shortfilms: 'Short Films', comedy: 'Comedy', entertainment: 'Entertainment', vlogs: 'Vlogs', magic: 'Magic' };
const MAX_EDGE_TTL = 300; // same cap as functions/_middleware.js

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function formatCount(n) {
  if (!n) return '0';
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}
function timeAgo(iso) {
  if (!iso) return '';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en', { day: 'numeric', month: 'short' });
}
const isFresh = (iso) => !!iso && Date.now() - new Date(iso).getTime() < 6 * 3600 * 1000;
export const thumbUrl = (v) => v.thumbnail_url || `https://img.youtube.com/vi/${v.youtube_video_id}/hqdefault.jpg`;

// Reads an API route the way a browser request would: from the edge cache
// that functions/_middleware.js fills, or by running the route and storing
// its response there under the same rules.
async function apiJson(context, path, handler, params = {}) {
  const url = new URL(path, context.request.url).toString();
  const key = new Request(url, { method: 'GET' });
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const res = await handler({ ...context, request: new Request(url), params });
  const cc = res.headers.get('cache-control') || '';
  const sMaxAge = Number(cc.match(/s-maxage=(\d+)/)?.[1] || 0);
  if (res.status === 200 && /\bpublic\b/.test(cc) && sMaxAge && !res.headers.has('set-cookie')) {
    const stored = new Response(res.clone().body, res);
    stored.headers.set('cache-control', `public, max-age=${Math.min(sMaxAge, MAX_EDGE_TTL)}`);
    context.waitUntil(cache.put(key, stored));
  }
  return res.json();
}

const playIcon = icon('play');

// Returns { html, image } for the featured box, or null.
export async function genreFeature(context, slug, genre) {
  if (genre.kind === 'top10_top100') {
    const { chart = [] } = await apiJson(context, '/api/chart', chartApi);
    const hero = chart[0];
    if (!hero) return null;
    const envelope = [0.22, 0.32, 0.46, 0.62, 0.8, 0.95, 1, 0.9, 0.74, 0.58, 0.72, 0.84, 0.66, 0.48, 0.34, 0.24];
    const bars = envelope.map((h, i) => `<i style="height:${Math.round(h * 52)}px;animation-delay:${((i % 6) * 0.13).toFixed(2)}s"></i>`).join('');
    return {
      image: thumbUrl(hero),
      html: `<div class="feature-hero" id="feature-hero" style="background-image:url('${esc(thumbUrl(hero))}')">
      <div class="feature-wave" aria-hidden="true">${bars}</div>
      <div class="feature-body">
        <span class="feature-pill">#1 this week</span>
        <div class="feature-title">${esc(hero.title)}</div>
        <div class="feature-meta">${esc([hero.channel_name, hero.view_count ? `${formatCount(hero.view_count)} plays` : null].filter(Boolean).join(' · '))}</div>
        <div class="feature-actions"><button class="feature-btn" type="button">${playIcon} Play the chart</button></div>
      </div>
    </div>`,
    };
  }

  if (slug === 'news') {
    const { latest = [] } = await apiJson(context, `/api/genre/${genre.category}`, genreApi, { category: genre.category });
    const lead = latest[0];
    if (!lead) return null;
    return {
      image: thumbUrl(lead),
      html: `<div class="feature-hero" id="feature-hero" style="background-image:url('${esc(thumbUrl(lead))}')">
      <div class="feature-body">
        ${isFresh(lead.published_at) ? '<span class="feature-pill breaking">Breaking</span>' : '<span class="feature-pill">Top story</span>'}
        <div class="feature-title">${esc(lead.title)}</div>
        <div class="feature-meta">${esc([lead.channel_name, timeAgo(lead.published_at)].filter(Boolean).join(' · '))}</div>
        <div class="feature-actions">
          <button class="feature-btn" type="button">${playIcon} Play bulletin</button>
          <button class="feature-btn outline" type="button">Watch this story</button>
        </div>
      </div>
    </div>`,
    };
  }

  if (genre.kind === 'multi_trending_latest') {
    const results = await Promise.all(
      genre.categories.map((cat) => apiJson(context, `/api/genre/${cat}`, genreApi, { category: cat }).catch(() => ({ trending: [], latest: [] })))
    );
    const trending = results.flatMap((r) => r.trending || []).sort((a, b) => (b.trend_score || 0) - (a.trend_score || 0)).slice(0, 20);
    const latest = results.flatMap((r) => r.latest || []).sort((a, b) => new Date(b.published_at) - new Date(a.published_at)).slice(0, 20);
    const seen = new Set();
    const picks = [...trending, ...latest]
      .filter((v) => !seen.has(v.youtube_video_id) && seen.add(v.youtube_video_id))
      .sort((a, b) => (b.view_count || 0) - (a.view_count || 0))
      .slice(0, 5);
    const v = picks[0];
    if (!v) return null;
    return {
      image: thumbUrl(v),
      html: `<div class="feature-hero" id="feature-hero" style="background-image:url('${esc(thumbUrl(v))}')">
      <div class="feature-body" id="feature-body">
      <span class="feature-pill">${esc(CATEGORY_LABEL[v.category] || v.category || 'CHIMAL')}</span>
      <div class="feature-title">${esc(v.title)}</div>
      <div class="feature-meta">${esc([v.channel_name, v.view_count ? `${formatCount(v.view_count)} views` : null].filter(Boolean).join(' · '))}</div>
      <div class="feature-actions"><button class="feature-btn" type="button">${playIcon} Watch</button></div></div>
      <div class="feature-dots" id="feature-dots">${picks.map((_, i) => `<button type="button" class="${i === 0 ? 'on' : ''}" aria-label="Show title ${i + 1}"></button>`).join('')}</div>
    </div>`,
    };
  }
  return null;
}
