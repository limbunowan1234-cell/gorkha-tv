import { apiFetch, escapeHtml, videoCardHTML, creatorUrl } from './api.js';
import { initAuthNav } from './auth.js';
import { loaderHTML } from './loader.js';

initAuthNav();

const input = document.getElementById('search-input');
const form = document.getElementById('search-form');
const clearButton = document.getElementById('search-clear');
const resultsEl = document.getElementById('search-results');
const statusEl = document.getElementById('search-status');
let debounceTimer = null;
let requestVersion = 0;
const MAX_QUERY_LENGTH = 120;

function normalizeQuery(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY_LENGTH).trim();
}

function updateSearchUrl(query) {
  const params = new URLSearchParams(window.location.search);
  if (query) params.set('q', query);
  else params.delete('q');
  const search = params.toString();
  history.replaceState(null, '', `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`);
}

function renderEmptySearch() {
  resultsEl.innerHTML = `<div class="empty"><div class="empty-icon">🔍</div><h3>Search GorkhaTV</h3><p>Try a video title, creator, category, or place.</p></div>`;
}

function scheduleSearch(value, { immediate = false, updateUrl = true } = {}) {
  clearTimeout(debounceTimer);
  const query = normalizeQuery(value);
  const version = ++requestVersion;
  if (updateUrl) updateSearchUrl(query);
  if (clearButton) clearButton.hidden = !query;

  if (!query) {
    renderEmptySearch();
    resultsEl.setAttribute('aria-busy', 'false');
    statusEl.textContent = 'Search cleared.';
    return;
  }

  resultsEl.innerHTML = `<div class="loading">${loaderHTML()}</div>`;
  resultsEl.setAttribute('aria-busy', 'true');
  statusEl.textContent = `Searching for ${query}.`;
  if (immediate) runSearch(query, version);
  else debounceTimer = setTimeout(() => runSearch(query, version), 300);
}

async function runSearch(query, version) {
  try {
    const data = await apiFetch(`/search?q=${encodeURIComponent(query)}`);
    if (version !== requestVersion) return;
    const videos = Array.isArray(data.videos) ? data.videos : [];
    const creators = Array.isArray(data.creators) ? data.creators : [];

    if (!videos.length && !creators.length) {
      resultsEl.innerHTML = `<div class="empty"><div class="empty-icon">😕</div><h3>No results for “${escapeHtml(query)}”</h3><p>Try a shorter phrase or search for a creator, category, or place.</p></div>`;
      statusEl.textContent = `No results for ${query}.`;
      return;
    }

    let html = '';
    if (creators.length) {
      html += `<section class="search-results-group" aria-labelledby="search-creators-title"><h2 class="search-section-title" id="search-creators-title">Creators <span class="count">${creators.length}</span></h2>`;
      html += `<div class="creator-mini-row">${creators.map(creatorMiniHTML).join('')}</div>`;
      html += '</section>';
    }
    if (videos.length) {
      html += `<section class="search-results-group" aria-labelledby="search-videos-title"><h2 class="search-section-title" id="search-videos-title">Videos <span class="count">${videos.length}</span></h2>`;
      html += `<div class="search-grid">${videos.map(videoCardHTML).join('')}</div>`;
      html += '</section>';
    }
    resultsEl.innerHTML = html;
    statusEl.textContent = `${videos.length} videos and ${creators.length} creators found for ${query}.`;
  } catch (err) {
    if (version !== requestVersion) return;
    resultsEl.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><h3>Search failed</h3><p>${escapeHtml(err.message)}</p></div>`;
    statusEl.textContent = 'Search failed.';
  } finally {
    if (version === requestVersion) resultsEl.setAttribute('aria-busy', 'false');
  }
}

function creatorMiniHTML(c) {
  return `
    <a class="creator-mini" href="${creatorUrl(c)}">
      ${c.thumbnail_url ? `<img src="${escapeHtml(c.thumbnail_url)}" alt="" loading="lazy">` : `<span class="creator-mini-placeholder" aria-hidden="true">${escapeHtml((c.channel_name || '?').charAt(0).toUpperCase())}</span>`}
      <span class="name">${escapeHtml(c.channel_name)}</span>
    </a>`;
}

const initialQuery = normalizeQuery(new URLSearchParams(window.location.search).get('q'));
input.value = initialQuery;
if (initialQuery) scheduleSearch(initialQuery, { immediate: true, updateUrl: false });

input.addEventListener('input', () => scheduleSearch(input.value));
form.addEventListener('submit', (event) => {
  event.preventDefault();
  scheduleSearch(input.value, { immediate: true });
});
clearButton.addEventListener('click', () => {
  input.value = '';
  scheduleSearch('');
  input.focus();
});
input.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && input.value) {
    event.preventDefault();
    input.value = '';
    scheduleSearch('');
  }
});
window.addEventListener('popstate', () => {
  const query = normalizeQuery(new URLSearchParams(window.location.search).get('q'));
  input.value = query;
  scheduleSearch(query, { immediate: true, updateUrl: false });
});
