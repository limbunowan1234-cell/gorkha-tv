// Line icons used in place of emoji in headings, menus and player controls
// (css/aurora.css sizes them). Each returns an inline SVG string that inherits
// the surrounding text colour, so callers drop it into innerHTML exactly where
// an emoji used to go — the elements, classes and data-* hooks around it stay
// the same.

const PATHS = {
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M7 4.5h3.5v15H7zM13.5 4.5H17v15h-3.5z" fill="currentColor" stroke="none"/>',
  heart: '<path d="M12 20s-7.2-4.5-9.2-9A4.9 4.9 0 0 1 12 6.6a4.9 4.9 0 0 1 9.2 4.4c-2 4.5-9.2 9-9.2 9z"/>',
  heartFilled: '<path d="M12 20s-7.2-4.5-9.2-9A4.9 4.9 0 0 1 12 6.6a4.9 4.9 0 0 1 9.2 4.4c-2 4.5-9.2 9-9.2 9z" fill="currentColor"/>',
  comment: '<path d="M21 12a8 8 0 0 1-11.7 7.1L4 20.5l1.3-4.6A8 8 0 1 1 21 12z"/>',
  share: '<path d="M4 13v6.5h16V13M12 3.5v12M7.5 8 12 3.5 16.5 8"/>',
  youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="3.5"/><path d="M10 9.3v5.4l4.6-2.7z" fill="currentColor"/>',
  muted: '<path d="M11 5 6.5 8.8H3v6.4h3.5L11 19zM16 9.5l5 5M21 9.5l-5 5"/>',
  volume: '<path d="M11 5 6.5 8.8H3v6.4h3.5L11 19zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  bookmark: '<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7.5 8-7.5s8 3.1 8 7.5"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
  tv: '<rect x="3" y="5" width="18" height="12.5" rx="2.5"/><path d="M8 21h8"/>',
  camera: '<rect x="3" y="6.5" width="13" height="11" rx="2.5"/><path d="m16 10.5 5-3v9l-5-3z"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L3.5 9M4 13a8 8 0 0 0 14.6 4.5l1.9-2.5M3.5 4v5h5M20.5 20v-5h-5"/>',
  megaphone: '<path d="M3.5 10v4h3l9 5V5l-9 5zM18.5 9.5a3.5 3.5 0 0 1 0 5"/>',
};

export function icon(name, { size, label } = {}) {
  const dims = size ? ` width="${size}" height="${size}"` : '';
  const a11y = label ? ` role="img" aria-label="${label}"` : ' aria-hidden="true"';
  return `<svg class="gtv-icon"${dims} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${a11y}>${PATHS[name] || ''}</svg>`;
}
