// Shared viewer nav-auth widget, imported by every public page (home, watch,
// browse, search, creator). Uses Google Identity Services (GIS) — a button
// Google renders client-side, no redirect flow, no client secret needed —
// and POSTs the resulting id_token to /api/auth/google/verify.

import { escapeHtml, showToast } from './api.js';
import { icon } from './icons.js';
import { initBrandNav } from './brandNav.js';

let currentUser = null;

export function getCurrentUser() {
  return currentUser;
}

export async function initAuthNav() {
  initBrandNav();
  pingActivity(); // fire-and-forget, runs on every public page load — powers admin analytics (DAU/MAU)

  const navRight = document.getElementById('nav-right');
  if (!navRight) return;

  try {
    const res = await fetch('/api/auth/me', { credentials: 'include' });
    if (res.ok) {
      const data = await res.json();
      currentUser = data.user;
      renderUserNav();
      return;
    }
  } catch {
    /* fall through to sign-in button */
  }

  renderSignInButton();
}

// Counted only once a person actually interacts with the page (tap, click,
// key, scroll, wheel). Crawlers such as Googlebot run this script but never
// interact, and automated browsers announce themselves via
// navigator.webdriver, so neither inflates the visitor numbers.
// functions/api/track/ping.js also drops known bot user agents.
const HUMAN_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'];
let pingedUrl = null;
function pingActivity() {
  if (navigator.webdriver) return;
  // initAuthNav can run more than once for the same page (several modules
  // call it), which used to send two pings per page view. One per URL;
  // in-app navigation (js/router.js) changes the URL, so it still counts.
  if (pingedUrl === location.href) return;
  pingedUrl = location.href;
  let sent = false;
  const send = (e) => {
    if (sent || (e && e.isTrusted === false)) return;
    sent = true;
    HUMAN_EVENTS.forEach((t) => window.removeEventListener(t, send, true));
    fetch('/api/track/ping', { method: 'POST', credentials: 'include' }).catch(() => {});
  };
  HUMAN_EVENTS.forEach((t) => window.addEventListener(t, send, { capture: true, passive: true }));
}

async function renderSignInButton() {
  const navRight = document.getElementById('nav-right');
  navRight.innerHTML = `<div id="gsi-button-container"></div>`;

  try {
    const res = await fetch('/api/auth/config');
    const { googleClientId } = await res.json();
    if (!googleClientId) return; // sign-in not configured on this deployment — omit silently

    await loadGoogleIdentityScript();
    window.google.accounts.id.initialize({ client_id: googleClientId, callback: handleCredentialResponse });
    window.google.accounts.id.renderButton(document.getElementById('gsi-button-container'), {
      theme: 'filled_black',
      size: 'medium',
      shape: 'pill',
      // The full "Sign in with Google" pill is wider than a phone or small
      // laptop header has room for; Google's own icon-only button is the
      // same sign-in.
      ...(window.matchMedia('(max-width: 1023px)').matches ? { type: 'icon', shape: 'circle' } : {}),
    });
  } catch (err) {
    console.warn('Google sign-in unavailable:', err);
  }
}

function loadGoogleIdentityScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Failed to load Google Identity Services script.'));
    document.head.appendChild(script);
  });
}

async function handleCredentialResponse(response) {
  try {
    const res = await fetch('/api/auth/google/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ credential: response.credential }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Sign-in failed.');
    }

    const meRes = await fetch('/api/auth/me', { credentials: 'include' });
    const data = await meRes.json();
    currentUser = data.user;
    renderUserNav();
    showToast(`Welcome, ${currentUser.name || 'there'}!`);
  } catch (err) {
    showToast(err.message || 'Sign-in failed. Please try again.');
  }
}

function renderUserNav() {
  const navRight = document.getElementById('nav-right');
  const initial = currentUser.name ? currentUser.name[0].toUpperCase() : '?';

  navRight.innerHTML = `
    <div class="user-menu-wrap">
      <div class="user-avatar" onclick="window.__gtvToggleDropdown()" title="${escapeHtml(currentUser.name || '')}">
        ${currentUser.avatarUrl ? `<img src="${escapeHtml(currentUser.avatarUrl)}" alt="">` : initial}
      </div>
      <div class="user-dropdown" id="user-dropdown">
        <div class="dropdown-header">
          <div class="name">${escapeHtml(currentUser.name || '')}</div>
          <div class="email">${escapeHtml(currentUser.email || '')}</div>
        </div>
        <a href="/pages/my-favourites" class="dropdown-item">${icon('bookmark')} My Favourites</a>
        <a href="/pages/edit-profile" class="dropdown-item">${icon('edit')} Edit Profile</a>
        <hr class="dropdown-divider">
        <button onclick="window.__gtvLogout()" class="dropdown-item danger">Sign out</button>
      </div>
    </div>`;
}

window.__gtvToggleDropdown = () => {
  document.getElementById('user-dropdown')?.classList.toggle('open');
};

document.addEventListener('click', (e) => {
  const wrap = document.querySelector('.user-menu-wrap');
  if (wrap && !wrap.contains(e.target)) {
    document.getElementById('user-dropdown')?.classList.remove('open');
  }
});

window.__gtvLogout = async () => {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  window.location.reload();
};
