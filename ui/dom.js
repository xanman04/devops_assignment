// DOM text is always text, including user-controlled titles and chat messages.
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== undefined && value !== null && value !== false) node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  return node;
}
export const link = (label, href, attrs = {}) => el('a', {...attrs, href}, label);
export function external(label, url) {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return el('span', {}, label);
    return link(label, parsed.href, {target: '_blank', rel: 'noopener noreferrer'});
  } catch { return el('span', {}, label); }
}
export const message = text => el('p', {role: 'status', class: 'ui-message'}, text);
export function heading(title, description = '') {
  return el('header', {class: 'discover-masthead'}, el('h1', {}, title), description && el('p', {}, description));
}
// Assignment 1 building blocks, so every page shares its markup and classes.
export const safeColor = (value, fallback = '#8d95a6') => /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;
// Sets CSS custom properties such as --genre; colours come from the API, so check them with safeColor first.
export function styled(node, properties) {
  for (const [name, value] of Object.entries(properties)) node.style.setProperty(name, value);
  return node;
}
const svgNode = (tag, attrs) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};
export function icon(name, className = '') {
  const svg = svgNode('svg', {class: `live-icon ${className}`.trim(), 'aria-hidden': 'true'});
  svg.append(svgNode('use', {href: `#icon-${name}`}));
  return svg;
}
const formRoutes = ['login', 'register', 'create-event', 'edit-event', 'event-references', 'propose-venue', 'create-group', 'edit-group'];
// As in Assignment 1: return to the last ordinary page of this tab, skipping forms; otherwise follow the link.
function goBack(event) {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !window.navigation?.currentEntry) return;
  const entries = window.navigation.entries();
  for (let steps = 1, index = window.navigation.currentEntry.index - 1; index >= 0; steps += 1, index -= 1) {
    const url = new URL(entries[index].url);
    if (url.origin !== location.origin || url.pathname !== location.pathname) return;
    if (formRoutes.includes(url.hash.slice(1).split(/[/?]/)[0]) || url.hash === location.hash) continue;
    event.preventDefault(); history.go(-steps);
    return;
  }
}
export function backLink(href, label = 'Go back') {
  const svg = svgNode('svg', {viewBox: '0 0 24 24', 'aria-hidden': 'true'});
  svg.append(svgNode('path', {d: 'M15 5 8 12l7 7'}));
  return el('a', {class: 'detail-back', href, 'aria-label': label, title: label, onclick: goBack}, svg);
}
export const page = (...children) => el('div', {class: 'browse-page browse-page--discover'}, children);
export function sectionHeading(kicker, title, description = '') {
  return el('div', {class: 'event-section-heading'}, el('p', {class: 'event-section-kicker'}, kicker), el('h2', {}, title),
    description && el('p', {class: 'muted'}, description));
}
export function emptyPanel(title, text = '', action = null, slim = false) {
  return el('div', {class: `grp-empty-panel${slim ? ' grp-empty-panel--slim' : ''}`}, el('strong', {}, title), text && el('p', {}, text), action);
}
export function genreChip(category, href = '') {
  return styled(el(href ? 'a' : 'span', {class: 'genre', href: href || null}, category.name), {'--genre': safeColor(category.color)});
}
// Tolerates a missing item or category, as when the other service is unreachable.
export const accent = (item, fallback = '#8d95a6') => safeColor(item?.categories?.[0]?.color, fallback);
export const initial = name => String(name || '').trim().slice(0, 1).toUpperCase() || '?';
export const reload = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
// The router's loading line would otherwise sit above a page that is already drawn.
export const ready = root => root.querySelector('.ui-loading')?.remove();
// People (not groups) are marked, so pictures() can replace the letter with their picture.
export function avatar(id, name, person = false) {
  return styled(el('span', {class: 'grp-avatar', 'aria-hidden': 'true', 'data-person': person && id}, initial(name)), {'--hue': (Number(id) * 67 + 23) % 360});
}
const platforms = [['youtube', 'YouTube', ['youtube.com', 'youtu.be']], ['soundcloud', 'SoundCloud', ['soundcloud.com']],
  ['spotify', 'Spotify', ['spotify.com']]];
function platform(url) {
  let host = '';
  try { host = new URL(url).hostname; } catch { /* Labelled as a plain link. */ }
  return platforms.find(([, , hosts]) => hosts.some(name => host === name || host.endsWith(`.${name}`))) || ['link', 'Listen'];
}
// Tracks or sets, as in Assignment 1.
export function mediaList(records, numbered = true) {
  return el(numbered ? 'ol' : 'ul', {class: 'dj-media-list'}, records.map((record, index) => {
    const [key, label] = platform(record.url);
    const row = external('', record.url);
    row.className = `dj-media-row dj-media-row--${key}`;
    if (numbered) row.append(el('span', {class: 'dj-media-num'}, index + 1));
    row.append(el('span', {class: 'dj-media-title'}, record.title, record.artist_credit && el('small', {}, record.artist_credit)),
      el('span', {class: 'dj-media-source'}, `${label} ↗`));
    return el('li', {}, row);
  }));
}
// Assignment 1's date formats, written as in its templates: date(value, zone, 'D j M, H:i') gives "Tue 19 Jan, 21:00".
// Without a format it gives 'D j M Y, H:i'; an object of Intl options overrides parts of that.
export function date(value, zone = 'Europe/Paris', options = {}) {
  if (typeof options === 'string') {
    const parts = {};
    for (const {type, value: text} of new Intl.DateTimeFormat('en-US', {weekday: 'short', day: 'numeric', month: 'long', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone}).formatToParts(new Date(value))) parts[type] = text;
    const codes = {D: parts.weekday, j: parts.day, d: parts.day.padStart(2, '0'), M: parts.month.slice(0, 3), F: parts.month,
      Y: parts.year, H: parts.hour, i: parts.minute};
    return options.replace(/[DjdMFYHi]/g, code => codes[code]);
  }
  return new Intl.DateTimeFormat('en-GB', {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone, ...options}).format(new Date(value))
    .replace(/^(\w{3}), /, '$1 ').replace('Sept', 'Sep');
}
// Assignment 1's 404 and error pages share this layout.
export function statusPage(code, title, text) {
  return el('div', {class: 'status-page'}, el('span', {class: 'status-code'}, code), el('h1', {}, title), el('p', {}, text),
    el('div', {class: 'status-actions'}, link('Back to Discover', '#discover', {class: 'btn btn-primary'}), link('Near me', '#near', {class: 'btn btn-ghost'})));
}
export const button = (text, action, attrs = {}) => el('button', {type: 'button', ...attrs, onclick: action}, text);
export function field(label, name, type = 'text', attrs = {}) {
  return el('label', {}, label, el('input', {name, type, ...attrs}));
}
export function formAction(form, action) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('[type=submit]');
    if (submit.disabled) return;
    submit.disabled = true;
    let status = form.querySelector('[role=status]');
    if (!status) { status = message(''); form.append(status); }
    status.textContent = 'Saving…';
    try { await action(new FormData(form)); status.textContent = 'Saved.'; }
    catch (error) { status.textContent = error.message; }
    finally { submit.disabled = false; }
  });
  return form;
}
