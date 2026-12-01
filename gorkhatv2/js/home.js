import { apiFetch, ytThumb, watchUrl, categoryUrl, escapeHtml, videoCardHTML, numberedCardHTML, continueWatchingCardHTML, creatorCardHTML } from './api.js';
import { initAuthNav } from './auth.js';
import { GENRES } from './genres.js';
import { registerTeardown, navigate } from './router.js';
import { loaderHTML } from './loader.js';
import { fetchMagic, magicCardsHTML } from './productFeatures.js';

const LOCATION_EMOJI = { Darjeeling: '🏔️', Kalimpong: '🌄', Kurseong: '🌿', Mirik: '🌸', Siliguri: '🏙️', Sikkim: '🏞️' };
const CATEGORY_EMOJI = { movies: '🎞️', webseries: '📺', shortfilms: '🎬', comedy: '😂', vlogs: '🎥', travel: '🌍', food: '🍜', culture: '🎭', music: '🎵', interviews: '🎤', entertainment: '🍿', sports: '⚽', events: '🎉', magic: '🪄' };
const LOCATIONS = ['Darjeeling', 'Kalimpong', 'Kurseong', 'Mirik', 'Siliguri', 'Sikkim'];
// Movies/Web Series/Short Films/Comedy/Vlogs/Travel lead the category-rows
// section — the "premium content" prioritization the homepage redesign
// asked for. News is never in byCategory at all (see functions/api/home.js)
// — it now lives at its own branded destination, /category/news, reachable
// via nav.
const CATEGORY_ROW_ORDER = ['movies', 'webseries', 'shortfilms', 'comedy', 'vlogs', 'travel', 'food', 'culture', 'music', 'interviews', 'entertainment', 'magic', 'sports', 'events'];
// Overrides for slugs whose naive "capitalize the slug" label would be
// wrong (matches shared/schema.sql's categories.label for these two — the
// rest are single words where capitalizing the slug already matches).
const CATEGORY_LABEL_OVERRIDES = { webseries: 'Web Series', shortfilms: 'Short Films' };
// Music's "See all" points at the dedicated Top 100 chart page instead of
// the generic category browse grid — every other category still uses
// categoryUrl(slug) as normal.
const CATEGORY_LINK_OVERRIDES = { music: '/pages/chart.html' };
// Duplicated per-file constant, same convention as BEATS_COLOR elsewhere.
const DEFAULT_RED = '#C27C55'; // copper — the sitewide default accent (css/theme.css)

let heroItems = [];
let heroIndex = 0;
let heroTimer = null;
let heroPaused = false;
let heroPointerInside = false;
let heroFocused = false;

function initApp() {
  // This module is re-imported fresh on every router transition landing on
  // "/" (see js/router.js's entryScriptFor()), not just on a real page
  // load — heroTimer is a module-level setInterval whose id lives only in
  // THIS instance's closure, so the NEXT instance's own heroTimer variable
  // can never clear it directly. Registering the clear here, inside the
  // same closure that owns heroTimer, is what lets the router actually
  // stop it when the viewer navigates away (same pattern js/watch.js uses
  // for its own timers).
  registerTeardown(stopHeroTimer);

  // Home has no theme of its own — a Beats/genre page arriving via the
  // router may have left --red overridden on <html>, which the
  // #page-content swap alone never resets (see js/chart.js's own comment
  // on the same fix).
  document.documentElement.style.setProperty('--red', DEFAULT_RED);
  document.documentElement.dataset.brand = 'gorkhatv';
  document.documentElement.style.setProperty('--terrace-pattern', 'url(/patterns/gorkhatv-terrace-pattern.svg)');

  loadHome();
  renderGenrePills();
  initCategoryPills();
  initSearch();
  initAuthNav();
  initHeroControls();
  initHeroSwipe();
}

// The 4 Gorkha TV products (CHIMAL/KHABAR/SWARA/UKAALI) — static, no API
// call needed, so this renders instantly rather than waiting on loadHome().
// Each button is one of the real Gorkha TV Brand Pack hero banners
// (gorkhatv2/images/menu-banners/*.jpg) — GENRES' own slugs don't match the
// product names 1:1 (news->khabar, music->swara, shorts->ukaali), hence
// this small explicit map rather than deriving the filename from g.slug.
const BANNER_IMAGE = { chimal: 'chimal', news: 'khabar', music: 'swara', shorts: 'ukaali' };
// Caption under each banner (css/theme.css .genre-banner-caption) — the
// division's name in its accent plus one line on what it holds.
const BANNER_CAPTION = {
  chimal: { color: 'var(--chimal-accent)', line: 'Films, comedy and everything to watch' },
  news: { color: 'var(--khabar-accent)', line: 'News and reporting from the hills' },
  music: { color: 'var(--swara-accent)', line: 'Songs and music videos' },
  shorts: { color: 'var(--ukaali-accent)', line: 'Reels and shorts, swipe away' },
};
function renderGenrePills() {
  const bar = document.getElementById('genre-pills');
  if (!bar) return;
  bar.innerHTML = GENRES.map(
    (g) => {
      // Resized variants (640/1280 WebP + a 1280 JPEG fallback) — the
      // 1920px originals are 300-490 KB each and only stay for genre pages'
      // og:image. Banners show 2-up on desktop (~650px) and full-width on
      // phones. Shown 4-up on desktop, 2-up on tablets, 1-up on phones.
      const base = `/images/menu-banners/${BANNER_IMAGE[g.slug]}`;
      const caption = BANNER_CAPTION[g.slug];
      return `<a class="genre-banner" href="${g.href}" style="--div-color: ${caption.color}"><picture>
        <source type="image/webp" srcset="${base}-640.webp 640w, ${base}-1280.webp 1280w" sizes="(max-width: 560px) 100vw, (max-width: 1200px) 50vw, 340px">
        <img src="${base}-1280.jpg" width="1280" height="720" alt="" loading="lazy" decoding="async">
      </picture><span class="genre-banner-caption"><span class="genre-banner-name">${escapeHtml(g.label)}</span><span class="genre-banner-tagline">${escapeHtml(caption.line)}</span></span></a>`;
    }
  ).join('');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

async function loadHome() {
  try {
    const data = await apiFetch('/home');
    heroItems = data.hero || [];

    renderHero();
    startHeroTimer();
    renderRowCards('trending-row', data.trending, { hideIfEmpty: true, hideWrap: true });
    renderRowCards('latest-row', data.latest);
    renderLocationRows(data.byLocation || {});
    renderCategoryRows(data.byCategory || {});
    renderMagicRow();
    renderCreatorRow(data.featuredCreators || []);

    if (data.error) console.warn('[home] partial data:', data.error);
  } catch (err) {
    console.error('Failed to load homepage:', err);
    document.querySelectorAll('.cards-scroll').forEach((el) => {
      el.innerHTML = `<div style="color:var(--muted);font-size:13px;padding:8px 0;">Couldn't load content right now — please try again shortly.</div>`;
    });
  }

  loadPersonalizedRows();
}

// Separate request from /api/home on purpose — this data is per-viewer and
// must never be cached at a shared/edge layer (see functions/api/home/personalized.js).
// Its own independent try/catch so a failure here never takes down the rest
// of a homepage that already rendered successfully.
async function loadPersonalizedRows() {
  try {
    const { continueWatching, becauseYouLiked } = await apiFetch('/home/personalized');
    renderRowCards('continue-watching-row', continueWatching, { hideIfEmpty: true, cardFn: continueWatchingCardHTML });

    const likedSection = document.getElementById('because-you-liked-section');
    if (becauseYouLiked && becauseYouLiked.items.length) {
      document.getElementById('because-you-liked-title').textContent = `✨ ${becauseYouLiked.label}`;
      likedSection.style.display = '';
      document.getElementById('because-you-liked-row').innerHTML = becauseYouLiked.items.map(videoCardHTML).join('');
    } else {
      likedSection.style.display = 'none';
    }
  } catch {
    // Cold start / not signed in / transient failure — both rows just stay
    // hidden, exactly like a viewer with no history yet would see.
  }
}

// The hero banner is by far the largest image on the site, so the stored
// thumbnail_url (YouTube's "high" quality, 480x360 — fine for a small card)
// looks visibly blurry stretched across it. Try YouTube's 1280x720
// maxresdefault first and fall back to the normal thumbnail if that specific
// video doesn't have one. A real video missing a maxres variant 404s
// cleanly, but YouTube's CDN can also serve a 200 OK 120x90 grey
// placeholder instead of erroring (confirmed directly) — the naturalWidth
// check below catches that case too, not just onerror.
function setHeroBackground(bg, item) {
  const fallback = () => {
    bg.style.backgroundImage = `url(${ytThumb(item)})`;
  };
  if (!item.youtube_video_id) return fallback();

  const maxres = new Image();
  maxres.onload = () => {
    if (maxres.naturalWidth > 120) bg.style.backgroundImage = `url(${maxres.src})`;
    else fallback();
  };
  maxres.onerror = fallback;
  maxres.src = `https://img.youtube.com/vi/${item.youtube_video_id}/maxresdefault.jpg`;
}

function renderHero() {
  if (!heroItems.length) return;
  const item = heroItems[heroIndex];
  const bg = document.getElementById('hero-bg');
  if (bg) setHeroBackground(bg, item);

  const tag = document.getElementById('hero-tag');
  const title = document.getElementById('hero-title');
  const desc = document.getElementById('hero-desc');
  const metaEl = document.getElementById('hero-meta');

  if (tag) tag.textContent = item.category || 'Featured';
  if (title) title.textContent = item.title || '';
  if (desc) desc.textContent = item.description || '';

  const meta = [];
  if (item.published_at) meta.push(`<span>${new Date(item.published_at).getFullYear()}</span>`);
  if (item.channel_name) meta.push(`<div class="dot"></div><span>${escapeHtml(item.channel_name)}</span>`);
  if (item.location) meta.push(`<div class="dot"></div><span class="lang-badge">${escapeHtml(item.location)}</span>`);
  if (metaEl) metaEl.innerHTML = meta.join('');

  const playBtn = document.getElementById('hero-play-btn');
  const moreBtn = document.getElementById('hero-more-btn');
  if (playBtn) playBtn.onclick = () => navigate(watchUrl(item));
  if (moreBtn) moreBtn.onclick = () => navigate(watchUrl(item));

  const dotsEl = document.getElementById('hero-dots');
  if (dotsEl) {
    dotsEl.innerHTML = heroItems
      .map((_, i) => `<button class="hero-dot${i === heroIndex ? ' active' : ''}" type="button" data-hero-index="${i}" aria-label="Show featured video ${i + 1}"${i === heroIndex ? ' aria-current="true"' : ''}></button>`)
      .join('');
  }
  const controls = document.querySelector('.hero-controls');
  if (controls) controls.hidden = heroItems.length < 2;
}

function goToHero(index) {
  if (!heroItems.length) return;
  heroIndex = (index + heroItems.length) % heroItems.length;
  renderHero();
  startHeroTimer();
}

window.__gtvGoHero = goToHero;

function stopHeroTimer() {
  clearInterval(heroTimer);
  heroTimer = null;
}

function initHeroControls() {
  const hero = document.querySelector('.hero');
  const previous = document.getElementById('hero-previous');
  const next = document.getElementById('hero-next');
  const toggle = document.getElementById('hero-toggle');
  const dots = document.getElementById('hero-dots');
  if (!hero) return;

  hero.addEventListener('pointerenter', () => {
    heroPointerInside = true;
    stopHeroTimer();
  });
  hero.addEventListener('pointerleave', () => {
    heroPointerInside = false;
    startHeroTimer();
  });
  hero.addEventListener('focusin', () => {
    heroFocused = true;
    stopHeroTimer();
  });
  hero.addEventListener('focusout', (event) => {
    if (!hero.contains(event.relatedTarget)) {
      heroFocused = false;
      startHeroTimer();
    }
  });
  previous?.addEventListener('click', () => goToHero(heroIndex - 1));
  next?.addEventListener('click', () => goToHero(heroIndex + 1));
  dots?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-hero-index]');
    if (button) goToHero(Number(button.dataset.heroIndex));
  });

  if (toggle && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    toggle.hidden = true;
  } else {
    toggle?.addEventListener('click', () => {
      heroPaused = !heroPaused;
      toggle.classList.toggle('is-paused', heroPaused);
      toggle.setAttribute('aria-label', heroPaused ? 'Resume featured video rotation' : 'Pause featured video rotation');
      if (heroPaused) stopHeroTimer();
      else startHeroTimer();
    });
  }
}

function startHeroTimer() {
  stopHeroTimer();
  if (heroItems.length <= 1 || heroPaused || heroPointerInside || heroFocused) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  heroTimer = setInterval(() => {
    heroIndex = (heroIndex + 1) % heroItems.length;
    renderHero();
  }, 7000);
}

// Swipe left/right to move through the hero — dots/timer alone aren't
// enough on touch devices where there's no hover/click affordance for "next".
function initHeroSwipe() {
  const hero = document.querySelector('.hero');
  if (!hero) return;
  let startX = 0;
  let startY = 0;

  hero.addEventListener('touchstart', (e) => {
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  hero.addEventListener('touchend', (e) => {
    if (heroItems.length <= 1) return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return; // too short, or more vertical than horizontal — not a swipe

    goToHero(dx < 0 ? heroIndex + 1 : heroIndex - 1);
  }, { passive: true });
}

function renderRowCards(id, items, opts = {}) {
  const el = document.getElementById(id);
  if (!el) return;
  const items_ = items || [];
  if (opts.hideIfEmpty) {
    const rowWrap = el.closest('.row');
    if (rowWrap) rowWrap.style.display = items_.length ? '' : 'none';
  }
  if (!items_.length) {
    el.innerHTML = opts.hideIfEmpty ? '' : `<div style="color:var(--muted);font-size:13px;padding:8px 0;">No content yet.</div>`;
    return;
  }
  el.innerHTML = items_.map(opts.cardFn || videoCardHTML).join('');
}

function renderLocationRows(byLocation) {
  const wrap = document.getElementById('location-rows');
  if (!wrap) return;
  const rows = LOCATIONS.filter((loc) => (byLocation[loc] || []).length).map((loc) => ({
    title: `${LOCATION_EMOJI[loc] || ''} Top 10 ${loc}`,
    link: `/location/${encodeURIComponent(loc)}`,
    items: byLocation[loc],
  }));
  wrap.innerHTML = rows.map((row, i) => rowHTML(`loc-row-${i}`, row)).join('');
  rows.forEach((row, i) => {
    // Netflix-style numbered treatment — these rows are genuinely ranked
    // (see functions/api/home.js), so the giant rank number is honest, not
    // just decorative.
    document.getElementById(`loc-row-${i}`).innerHTML = row.items.map((v, idx) => numberedCardHTML(v, idx + 1)).join('');
  });
}

// Magic is almost all Shorts, which the homepage rows exclude by design — so
// it gets its own strip here (Shorts open in the reels page).
async function renderMagicRow() {
  const section = document.getElementById('magic-section');
  const row = document.getElementById('magic-row');
  if (!section || !row) return;
  try {
    const items = await fetchMagic(16);
    if (!items.length) return;
    section.style.display = '';
    row.innerHTML = magicCardsHTML(items);
  } catch {
    /* a bonus strip: stays hidden */
  }
}

function renderCategoryRows(byCategory) {
  const wrap = document.getElementById('category-rows');
  if (!wrap) return;
  // Fixed priority order (CATEGORY_ROW_ORDER), not insertion/SQL-result
  // order, then any category not in that list (future-proofing) tacked on
  // at the end. Every row here is genuinely engagement-ranked, see
  // functions/api/home.js — all "Top 10", no exceptions (News, the one
  // former exception, no longer appears here at all).
  const slugs = [...CATEGORY_ROW_ORDER, ...Object.keys(byCategory).filter((s) => !CATEGORY_ROW_ORDER.includes(s))];
  const rows = slugs
    .filter((slug) => (byCategory[slug] || []).length)
    .map((slug) => {
      const label = CATEGORY_LABEL_OVERRIDES[slug] || slug.charAt(0).toUpperCase() + slug.slice(1);
      return {
        title: `${CATEGORY_EMOJI[slug] || ''} Top 10 ${label}`,
        link: CATEGORY_LINK_OVERRIDES[slug] || categoryUrl(slug),
        items: byCategory[slug],
      };
    });
  wrap.innerHTML = rows.map((row, i) => rowHTML(`cat-row-${i}`, row)).join('');
  rows.forEach((row, i) => {
    document.getElementById(`cat-row-${i}`).innerHTML = row.items.map((v, idx) => numberedCardHTML(v, idx + 1)).join('');
  });
}

function renderCreatorRow(creators) {
  const section = document.getElementById('creators-row-section');
  const el = document.getElementById('creators-row');
  if (!section || !el) return;
  if (!creators.length) {
    section.style.display = 'none';
    return;
  }
  section.style.display = '';
  el.innerHTML = creators.map(creatorCardHTML).join('');
}

function rowHTML(id, row) {
  return `
    <div class="row">
      <div class="row-header">
        <h2 class="row-title">${row.title}</h2>
        <a href="${row.link}" class="see-all">See all →</a>
      </div>
      <div class="cards-scroll" id="${id}"><div class="loading">${loaderHTML()}</div></div>
    </div>`;
}

// Real <a href> pills, not click-delegated <div>s — every category becomes
// a genuine crawlable internal link from the homepage (SEO/discovery: a
// crawler that never runs JS still finds every /category/:slug page this
// way, and ctrl/middle-click "open in new tab" now works too).
function initCategoryPills() {
  const bar = document.getElementById('cats-bar');
  if (!bar) return;
  apiFetch('/categories')
    .then(({ categories }) => {
      const pills = [{ slug: '', label: 'All' }, ...categories.map((c) => ({ slug: c.slug, label: c.label }))];
      bar.innerHTML = pills
        .map((p) => `<a class="cat-pill ${p.slug === '' ? 'active' : ''}" href="${p.slug ? categoryUrl(p.slug) : '/'}">${escapeHtml(p.label)}</a>`)
        .join('');
    })
    .catch(() => {
      bar.innerHTML = '';
    });
}

function initSearch() {
  const input = document.getElementById('search-input');
  if (!input) return;
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const q = input.value.trim();
      window.location.href = q ? `/pages/search?q=${encodeURIComponent(q)}` : '/pages/search';
    }
  });
}
