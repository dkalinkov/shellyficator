function revealChannelNote() {
  let id;
  try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
  const field = document.getElementById(id);
  const editor = field?.closest('.detail-note-editor');
  if (!editor) return;
  editor.open = true;
  requestAnimationFrame(() => {
    field.scrollIntoView({block: 'center'});
    field.focus({preventScroll: true});
  });
}
window.addEventListener('hashchange', revealChannelNote);
revealChannelNote();

const sectionLinks = [...document.querySelectorAll('.detail-nav a')];
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (!visible.length) return;
    for (const link of sectionLinks) {
      const current = link.hash === '#' + visible[0].target.id;
      link.classList.toggle('tab-active', current);
      if (current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }, {rootMargin: '-48px 0px -55% 0px'});
  function observeSections() {
    observer.disconnect();
    for (const link of sectionLinks) {
      const section = document.querySelector(link.hash);
      if (section) observer.observe(section);
    }
  }
  observeSections();
  document.addEventListener('htmx:afterSettle', observeSections);
}

const clockFormat = new Intl.DateTimeFormat(undefined, {timeStyle: 'short'});
const dateFormat = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium'});
const preciseFormat = new Intl.DateTimeFormat(undefined, {dateStyle: 'full', timeStyle: 'long'});

function formatDetailTimes() {
  for (const element of document.querySelectorAll('time.detail-time')) {
    const instant = new Date(element.dateTime);
    if (Number.isNaN(instant.getTime())) continue;
    element.querySelector('[data-clock]').textContent = clockFormat.format(instant);
    element.querySelector('[data-date]').textContent = dateFormat.format(instant);
    element.title = preciseFormat.format(instant);
  }
}
formatDetailTimes();

document.addEventListener('htmx:afterSettle', () => {
  formatDetailTimes();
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
