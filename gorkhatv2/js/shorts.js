import { apiFetch, ytThumb, creatorUrl, escapeHtml, showToast } from './api.js';
import { initAuthNav, getCurrentUser } from './auth.js';
import { initCommentsDrawer, openComments } from './commentsDrawer.js';
import { loadYouTubeApi } from './youtubeApi.js';
import { icon } from './icons.js';

const feedEl = document.getElementById('shorts-feed');

const items = [];       // video metadata, index-aligned with slideEls
const slideEls = [];    // rendered <div class="shorts-slide">
const players = new Map(); // index -> YT.Player
let currentIndex = -1;
let isMuted = true;      // starts muted (autoplay policy); once the viewer unmutes once, stays unmuted for the session
let nextCursor = null;
let loadingMore = false;
let category = ''; // '' = everything; otherwise a category slug such as 'magic'

// Category chips above the feed (same set as the UKAALI app, Magic included).
const CHIPS = [
  { label: 'All', value: '' },
  { label: 'Magic', value: 'magic' },
  { label: 'Comedy', value: 'comedy' },
  { label: 'Vlogs', value: 'vlogs' },
  { label: 'Travel', value: 'travel' },
  { label: 'Music', value: 'music' },
  { label: 'News', value: 'news' },
  { label: 'Food', value: 'food' },
];
let favouriteIds = new Set(); // internal video ids the signed-in viewer already saved
let observer = null;
let activatedAt = null; // Date.now() when the current slide became active — dwell time is measured from here

init();

async function init() {
  await initAuthNav();
  initCommentsDrawer();
  loadFavouriteState();
  renderChips();

  const deepLinkId = getShortIdFromPath();
  try {
    if (deepLinkId) {
      const { video } = await apiFetch(`/videos/${encodeURIComponent(deepLinkId)}`);
      appendItems([video]);
      const more = await apiFetch(`/shorts?exclude=${encodeURIComponent(deepLinkId)}&limit=10`);
      appendItems(more.shorts);
      nextCursor = more.nextCursor;
    } else {
      const { shorts, nextCursor: nc } = await apiFetch('/shorts?limit=10');
      appendItems(shorts);
      nextCursor = nc;
    }
  } catch (err) {
    renderEmpty();
    return;
  }

  if (!items.length) {
    renderEmpty();
    return;
  }

  feedEl.querySelector('.shorts-loading')?.remove();
  setupObserver();
  setActive(0);
}

function renderChips() {
  const bar = document.getElementById('shorts-chips');
  if (!bar) return;
  placeChipsBelowHeader(bar);
  bar.innerHTML = CHIPS.map((c) => `<button class="shorts-chip${c.value === category ? ' on' : ''}" data-cat="${c.value}">${c.label}</button>`).join('');
  bar.onclick = (e) => {
    const btn = e.target.closest('.shorts-chip');
    if (btn && btn.dataset.cat !== category) loadCategory(btn.dataset.cat);
  };
}

// Switching chips resets the feed: tear down every player, clear the slides,
// and load page one of the chosen category.
async function loadCategory(cat) {
  recordDwellEvent(currentIndex);
  category = cat;
  renderChips();
  for (const player of players.values()) {
    try {
      player.destroy();
    } catch {
      /* already torn down */
    }
  }
  players.clear();
  items.length = 0;
  slideEls.length = 0;
  currentIndex = -1;
  nextCursor = null;
  loadingMore = false;
  feedEl.innerHTML = '<div class="shorts-loading">Loading…</div>';
  try {
    const { shorts, nextCursor: nc } = await apiFetch(`/shorts?limit=10${cat ? `&category=${encodeURIComponent(cat)}` : ''}`);
    nextCursor = nc;
    if (!shorts.length) {
      feedEl.innerHTML = `<div class="shorts-empty"><div style="font-size:32px;">🎬</div><div>No ${cat || ''} reels yet. Check back soon.</div></div>`;
      return;
    }
    feedEl.innerHTML = '';
    feedEl.scrollTop = 0;
    appendItems(shorts);
    setActive(0);
  } catch {
    renderEmpty();
  }
}

// The chips float over the feed just under the header, and each reel fills
// the screen below it. The header is one row on desktop but two on phones
// (logo row + division chips), so both follow its real height instead of a
// fixed 64px, which hid the chips and pushed each reel's bottom (and its
// YouTube button) under the phone tab bar.
let chipsPlaced = false;
function placeChipsBelowHeader(bar) {
  const nav = document.querySelector('nav.site-nav');
  if (!nav || chipsPlaced) return;
  chipsPlaced = true;
  const place = () => {
    const bottom = Math.round(nav.getBoundingClientRect().bottom);
    bar.style.top = `${bottom + 8}px`;
    // The reel height subtracts the header's real height (templates/shorts.html).
    document.documentElement.style.setProperty('--shorts-top', `${bottom}px`);
  };
  place();
  if ('ResizeObserver' in window) new ResizeObserver(place).observe(nav);
  window.addEventListener('resize', place);
}

function getShortIdFromPath() {
  const match = window.location.pathname.match(/\/shorts\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function loadFavouriteState() {
  if (!getCurrentUser()) return;
  try {
    const { favourites } = await apiFetch('/favourites');
    favouriteIds = new Set(favourites.map((f) => f.id));
  } catch {
    /* favourite state is a nice-to-have on this feed too */
  }
}

function renderEmpty() {
  feedEl.innerHTML = `<div class="shorts-empty"><div style="font-size:32px;">🎬</div><div>No Shorts yet — check back soon.</div></div>`;
}

function appendItems(newItems) {
  for (const item of newItems) {
    const index = items.length;
    items.push(item);
    const el = renderSlide(item, index);
    slideEls.push(el);
    feedEl.appendChild(el);
    if (observer) observer.observe(el);
  }
}

function renderSlide(item, index) {
  const el = document.createElement('div');
  el.className = 'shorts-slide';
  el.dataset.index = String(index);

  const poster = ytThumb(item);
  const isLiked = favouriteIds.has(item.id);

  el.innerHTML = `
    <div class="shorts-poster" style="background-image:url('${escapeHtml(poster)}')"></div>
    <div class="shorts-player-frame" id="yt-player-${index}"></div>
    <div class="shorts-tap-catcher" data-action="tap-catcher"></div>
    <div class="shorts-mute-flash" data-mute-flash>${icon('muted')}</div>
    <div class="shorts-scrim"></div>
    <svg class="shorts-ukaali-mark" viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(5.57 -5.71)"><path d="M18 86 L54 86 A11 11 0 0 0 54 64 L36 64 A11 11 0 0 1 36 42 L50 42 L60 34" fill="none" stroke="#5FC79B" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><path d="M47.0 23.5 L78.9 18.5 L67.0 48.5 Z" fill="#5FC79B" stroke="#5FC79B" stroke-width="7" stroke-linejoin="round"/></g></svg>
    <div class="shorts-info">
      <div class="shorts-info-card">
        <div class="shorts-creator" data-action="open-creator">
          <span>${escapeHtml(item.channel_name || 'Unknown creator')}</span>
        </div>
        <div class="shorts-title">${escapeHtml(item.title || '')}</div>
        ${item.location ? `<div class="shorts-meta"><span>${escapeHtml(item.location)}</span></div>` : ''}
      </div>
    </div>
    <div class="shorts-actions">
      <div>
        <button class="shorts-action-btn ${isLiked ? 'liked' : ''}" data-action="like" aria-label="Save">${icon(isLiked ? 'heartFilled' : 'heart')}</button>
        <div class="shorts-action-label">Save</div>
      </div>
      <div>
        <button class="shorts-action-btn" data-action="comments" aria-label="Comments">${icon('comment')}</button>
        <div class="shorts-action-label">Comments</div>
      </div>
      <div>
        <button class="shorts-action-btn" data-action="share" aria-label="Share">${icon('share')}</button>
        <div class="shorts-action-label">Share</div>
      </div>
      <div>
        <a class="shorts-action-btn" href="https://www.youtube.com/watch?v=${encodeURIComponent(item.youtube_video_id)}" target="_blank" rel="noopener" style="text-decoration:none;" aria-label="Watch on YouTube">${icon('youtube')}</a>
        <div class="shorts-action-label">YouTube</div>
      </div>
    </div>
  `;

  el.querySelector('[data-action="tap-catcher"]').addEventListener('click', (e) => handleTapCatcherTap(e, el, item));
  el.querySelector('[data-action="open-creator"]').addEventListener('click', () => {
    window.location.href = creatorUrl({ youtube_channel_id: item.youtube_channel_id });
  });
  el.querySelector('[data-action="like"]').addEventListener('click', (e) => toggleLike(item, e.currentTarget));
  el.querySelector('[data-action="comments"]').addEventListener('click', () => openComments(item));
  el.querySelector('[data-action="share"]').addEventListener('click', () => shareItem(item));

  return el;
}

// Single tap = mute toggle, double tap = like (Instagram/TikTok convention).
// A single tap's action is held for TAP_DELAY_MS to see whether a second tap
// follows — the standard, only-reliable-across-browsers way to disambiguate
// the two on a touchscreen, at the cost of a small (~250ms) delay before a
// genuine single tap toggles mute.
const TAP_DELAY_MS = 250;
const tapState = new WeakMap(); // slide el -> { count, timer }

function handleTapCatcherTap(e, slideEl, item) {
  const state = tapState.get(slideEl) || { count: 0, timer: null };
  state.count += 1;

  if (state.count === 1) {
    state.timer = setTimeout(() => {
      toggleMute(slideEl);
      state.count = 0;
    }, TAP_DELAY_MS);
  } else {
    clearTimeout(state.timer);
    state.count = 0;
    likeWithHeartBurst(item, slideEl, e);
  }
  tapState.set(slideEl, state);
}

async function likeWithHeartBurst(item, slideEl, e) {
  const rect = slideEl.getBoundingClientRect();
  spawnHeartBurst(slideEl, e.clientX - rect.left, e.clientY - rect.top);

  // Double-tap always likes — it never un-likes an already-saved Short, same
  // as Instagram: tapping twice on something you've already liked just
  // replays the animation.
  if (favouriteIds.has(item.id)) return;
  const btn = slideEl.querySelector('[data-action="like"]');
  await toggleLike(item, btn);
}

function spawnHeartBurst(slideEl, x, y) {
  const el = document.createElement('div');
  el.className = 'shorts-heart-burst burst';
  el.innerHTML = icon('heartFilled');
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  slideEl.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

function toggleMute(slideEl) {
  const index = Number(slideEl.dataset.index);
  const player = players.get(index);
  if (!player) return;
  isMuted = !isMuted;
  try {
    if (isMuted) player.mute();
    else player.unMute();
  } catch {
    return; // player object exists but isn't ready yet — ignore this tap
  }

  const flash = slideEl.querySelector('[data-mute-flash]');
  flash.innerHTML = icon(isMuted ? 'muted' : 'volume');
  flash.classList.add('show');
  clearTimeout(flash._timer);
  flash._timer = setTimeout(() => flash.classList.remove('show'), 500);
}

async function toggleLike(item, btn) {
  if (!getCurrentUser()) {
    showToast('Sign in to save Shorts');
    return;
  }
  const isLiked = favouriteIds.has(item.id);
  try {
    if (isLiked) {
      await fetch(`/api/favourites/${encodeURIComponent(item.id)}`, { method: 'DELETE', credentials: 'include' });
      favouriteIds.delete(item.id);
      btn.innerHTML = icon('heart');
      btn.classList.remove('liked');
      showToast('Removed from favourites');
    } else {
      await fetch('/api/favourites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ videoId: item.id }),
      });
      favouriteIds.add(item.id);
      btn.innerHTML = icon('heartFilled');
      btn.classList.add('liked');
      showToast('Added to favourites 🔖');
      postShortsEvent(item, 'liked');
    }
  } catch {
    showToast('Something went wrong — please try again.');
  }
}

// Personalization signal (see functions/api/shorts/event.js and
// shared/constants.js's SHORTS_AFFINITY_WEIGHTS) — fire-and-forget, never
// awaited, never blocks playback. sendBeacon is preferred because it's
// specifically designed to survive the exact moment this usually fires: the
// viewer already scrolling to the next slide or navigating away.
function postShortsEvent(item, eventType) {
  const payload = JSON.stringify({
    youtubeVideoId: item.youtube_video_id,
    category: item.category,
    channelId: item.youtube_channel_id,
    eventType,
  });
  if (navigator.sendBeacon) {
    navigator.sendBeacon('/api/shorts/event', new Blob([payload], { type: 'application/json' }));
  } else {
    fetch('/api/shorts/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
  }
}

// Classifies how the viewer treated the slide they just left: a quick bail
// (<3s) counts against that category/creator, a near-complete watch (>=80%
// of the video's own duration, or a flat 8s floor when duration is unknown)
// counts in favor. Anything in between is a neutral partial watch — not
// strong enough signal either way, so no event fires.
function recordDwellEvent(index) {
  if (index < 0 || activatedAt == null) return;
  const item = items[index];
  if (!item) return;

  const dwellSeconds = (Date.now() - activatedAt) / 1000;
  const duration = item.duration_seconds;
  const watchedFullThreshold = duration ? duration * 0.8 : 8;

  if (dwellSeconds < 3) postShortsEvent(item, 'skipped');
  else if (dwellSeconds >= watchedFullThreshold) postShortsEvent(item, 'watched_full');
}

// Flushes the currently-active slide's dwell event on tab close/navigation —
// setActive() only records the *previous* slide when the *next* one becomes
// active, so without this the very last slide a viewer watched before
// leaving would never get scored.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') recordDwellEvent(currentIndex);
});

async function shareItem(item) {
  const url = `${window.location.origin}/shorts/${item.youtube_video_id}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: item.title, url });
    } catch {
      /* user cancelled the share sheet — not an error */
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast('Link copied to clipboard');
  } catch {
    showToast(url);
  }
}


async function ensurePlayer(index) {
  if (index < 0 || index >= items.length) return;
  if (players.has(index)) return;
  const YT = await loadYouTubeApi();
  // Guard against a fast-scrolling viewer racing past this slide before the
  // async API load resolved, and against double-creation from overlapping calls.
  if (players.has(index) || index >= items.length) return;
  const item = items[index];
  const player = new YT.Player(`yt-player-${index}`, {
    videoId: item.youtube_video_id,
    playerVars: {
      autoplay: 1,
      mute: 1,
      controls: 1,
      rel: 0,
      fs: 0,
      playsinline: 1,
      loop: 1,
      playlist: item.youtube_video_id, // required by the API for loop:1 to work on a single video
    },
    events: {
      onReady: (e) => {
        if (isMuted) e.target.mute();
        else e.target.unMute();
        if (index === currentIndex) e.target.playVideo();
        else e.target.pauseVideo();
      },
    },
  });
  players.set(index, player);
}

function destroyFarPlayers(centerIndex) {
  for (const [index, player] of players.entries()) {
    if (Math.abs(index - centerIndex) > 1) {
      try {
        player.destroy();
      } catch {
        /* already torn down */
      }
      players.delete(index);
    }
  }
}

function setActive(index) {
  if (index === currentIndex || index < 0 || index >= items.length) return;
  recordDwellEvent(currentIndex);
  currentIndex = index;
  activatedAt = Date.now();

  ensurePlayer(index).then(() => {
    // Only the still-current slide should actually start playing — guards
    // against a stale ensurePlayer() resolving after the viewer has already
    // scrolled further. Also guards against calling playVideo() on a brand
    // new Player object whose methods aren't attached yet — the YT IFrame
    // API only fully wires up the instance once onReady fires, which is
    // where a *new* player's autoplay actually starts; this call only needs
    // to cover the revisit case (a player created earlier, already ready).
    if (index !== currentIndex) return;
    try {
      players.get(index)?.playVideo();
    } catch {
      /* not ready yet — the onReady handler will start it once it fires */
    }
  });
  ensurePlayer(index + 1); // preload exactly one video ahead, per the memory/perf budget

  for (const [i, player] of players.entries()) {
    if (i !== index) {
      try {
        player.pauseVideo();
      } catch {
        /* not ready yet */
      }
    }
  }

  destroyFarPlayers(index);

  if (index >= items.length - 3 && !loadingMore) fetchMore();
}

// Endless swipe: when the newest-to-oldest cursor runs out, the feed starts
// over from the top (re-ranked for this viewer by /api/shorts) instead of
// ending. Reels seen in the last RECENT_WINDOW slides are skipped so a loop
// doesn't replay what was just watched — unless the catalogue (or the chosen
// chip) is too small to avoid it, in which case repeats are fine.
const RECENT_WINDOW = 40;

async function fetchMore() {
  if (loadingMore) return;
  loadingMore = true;
  const catParam = category ? `&category=${encodeURIComponent(category)}` : '';
  try {
    let page = await apiFetch(`/shorts?limit=10${nextCursor ? `&cursor=${encodeURIComponent(nextCursor)}` : ''}${catParam}`);
    if (!page.shorts.length && nextCursor) page = await apiFetch(`/shorts?limit=10${catParam}`); // reached the end: loop
    nextCursor = page.nextCursor; // null → the next fetch starts over from the top
    if (!page.shorts.length) return;

    const recent = new Set(items.slice(-RECENT_WINDOW).map((v) => v.youtube_video_id));
    const fresh = page.shorts.filter((v) => !recent.has(v.youtube_video_id));
    let batch = fresh.length ? fresh : page.shorts;
    const lastId = items[items.length - 1]?.youtube_video_id;
    if (batch.length > 1 && batch[0].youtube_video_id === lastId) batch = [...batch.slice(1), batch[0]];
    appendItems(batch);
  } catch {
    /* transient — retried on the next swipe */
  } finally {
    loadingMore = false;
  }
}

function setupObserver() {
  observer = new IntersectionObserver(
    (entries) => {
      let best = null;
      for (const entry of entries) {
        if (entry.isIntersecting && (!best || entry.intersectionRatio > best.intersectionRatio)) {
          best = entry;
        }
      }
      if (best && best.intersectionRatio > 0.5) {
        setActive(Number(best.target.dataset.index));
      } else {
        // Nothing crossed the active threshold this tick (e.g. mid-scroll) —
        // still pause anything that dropped fully out of view.
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            const idx = Number(entry.target.dataset.index);
            const player = players.get(idx);
            if (player && idx !== currentIndex) {
              try {
                player.pauseVideo();
              } catch {
                /* not ready yet */
              }
            }
          }
        }
      }
    },
    { root: feedEl, threshold: [0, 0.25, 0.5, 0.6, 0.75, 1] }
  );
  slideEls.forEach((el) => observer.observe(el));
}

// Desktop keyboard nav — touch swipe is handled natively by CSS scroll-snap
// on .shorts-feed, which already gives correct paging + momentum on mobile
// without a hand-rolled touch handler fighting the browser's own scrolling.
window.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const target = e.key === 'ArrowDown' ? currentIndex + 1 : currentIndex - 1;
  slideEls[target]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
