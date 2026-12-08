function revealDetailField() {
  let id;
  try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
  const field = document.getElementById(id);
  if (!field?.matches('textarea, input')) return;
  const editor = field.closest('details');
  if (!editor) return;
  editor.open = true;
  requestAnimationFrame(() => {
    field.scrollIntoView({block: 'center'});
    field.focus({preventScroll: true});
  });
}
window.addEventListener('hashchange', revealDetailField);
revealDetailField();

const sectionNav = document.querySelector('.detail-nav');
const sectionLinks = [...sectionNav.querySelectorAll('a')];
let framePending = false;
let currentLink = sectionNav.querySelector('[aria-current="location"]');

function updateCurrentSection() {
  framePending = false;
  const sections = sectionLinks.filter(link => link.offsetWidth).map(link => ({
    link,
    section: document.getElementById(link.hash.slice(1)),
  })).filter(item => item.section);
  if (!sections.length) return;

  // Anchor navigation leaves room for both sticky notices and the section bar.
  const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const margin = parseFloat(getComputedStyle(sections[0].section).scrollMarginTop) || 0;
  const line = Math.max(sectionNav.getBoundingClientRect().bottom, padding + margin) + 1;
  let current = sections[0].link;
  for (const {link, section} of sections) {
    if (section.getBoundingClientRect().top <= line) current = link;
  }
  if (scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 1) {
    // At the end, a short target may never reach the bar.
    const target = document.querySelector(':target');
    const chosen = target && target.getBoundingClientRect().top >= line - 2
      && sections.find(({section}) => section.contains(target));
    current = chosen ? chosen.link : sections.at(-1).link;
  }

  if (current !== currentLink) {
    currentLink?.classList.remove('tab-active');
    currentLink?.removeAttribute('aria-current');
    current.classList.add('tab-active');
    current.setAttribute('aria-current', 'location');
    currentLink = current;
  }
  if (sectionNav.scrollWidth > sectionNav.clientWidth) {
    const bounds = sectionNav.getBoundingClientRect();
    const active = current.getBoundingClientRect();
    if (active.left < bounds.left) sectionNav.scrollLeft += active.left - bounds.left;
    if (active.right > bounds.right) sectionNav.scrollLeft += active.right - bounds.right;
  }
}

function scheduleSectionUpdate() {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(updateCurrentSection);
}
window.addEventListener('scroll', scheduleSectionUpdate, {passive: true});
window.addEventListener('resize', scheduleSectionUpdate);
window.addEventListener('hashchange', scheduleSectionUpdate);
document.addEventListener('htmx:afterSettle', scheduleSectionUpdate);
document.addEventListener('htmx:oobBeforeSwap', event => {
  if (event.detail.target.id !== 'detail-history' || !document.getElementById('earlier-captures')?.open) return;
  const incoming = event.detail.fragment.querySelector('#earlier-captures');
  if (incoming) incoming.open = true;
});
if ('ResizeObserver' in window) new ResizeObserver(scheduleSectionUpdate).observe(document.getElementById('main'));
scheduleSectionUpdate();

document.addEventListener('htmx:afterSettle', () => {
  const heading = document.getElementById('device-heading');
  if (heading) initializeLabelColors(heading);
});

document.addEventListener('submit', event => {
  if (event.defaultPrevented) return;
  if (!event.target.matches('[data-device-action]')) return;
  const button = event.submitter;
  if (!button) return;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
});
window.addEventListener('pageshow', () => {
  for (const button of document.querySelectorAll('[data-device-action] button[aria-busy="true"]')) {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
});
