// Division title in the header. On a CHIMAL / KHABAR / SWARA / UKAALI page
// (a division page, or a watch page for one of their videos) the header leads
// with that division's name, and Gorkha TV shrinks to its round logo mark
// (css/aurora.css styles both). Follows <html data-brand>, which each page's
// own script already sets, so it also updates on in-app navigation where the
// header itself is never swapped (js/router.js).

const DIVISIONS = {
  chimal: { label: 'CHIMAL', href: '/genre/chimal' },
  khabar: { label: 'KHABAR', href: '/genre/news' },
  swara: { label: 'SWARA', href: '/genre/music' },
  ukaali: { label: 'UKAALI', href: '/shorts' },
};

let started = false;

export function initBrandNav() {
  if (started) return;
  const logo = document.querySelector('nav.site-nav .site-logo');
  if (!logo) return;
  started = true;

  const title = document.createElement('a');
  title.className = 'nav-division-title';
  title.hidden = true;
  logo.insertAdjacentElement('afterend', title);

  const update = () => {
    const division = DIVISIONS[document.documentElement.dataset.brand];
    document.documentElement.classList.toggle('in-division', !!division);
    title.hidden = !division;
    if (!division) return;
    title.textContent = division.label;
    title.href = division.href;
    title.setAttribute('aria-label', `${division.label} on Gorkha TV`);
  };

  update();
  new MutationObserver(update).observe(document.documentElement, { attributes: true, attributeFilter: ['data-brand'] });
}
