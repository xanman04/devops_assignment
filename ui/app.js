import {message, statusPage} from './dom.js';
import {discover, eventDetail, genre, artist, near} from './discovery.js';
import * as accounts from './accounts.js';
import * as groups from './groups.js';
import {moderation} from './moderation.js';
import {listeningLinks} from './references.js';
import {currentUser, wake} from './api.js';

let active;
const accountPages = ['my-events', 'groups', 'notifications', 'create-event', 'edit-event', 'event-references', 'propose-venue',
  'create-group', 'edit-group', 'moderation'];
// Assignment 1's 403, 404 and 500 pages. It had none for a service that is down or asleep.
const statusPages = {
  403: ['403', 'Access unavailable', 'Your account does not have permission for this action.'],
  404: ['404', 'Unavailable', 'This page or record is unavailable.'],
  500: ['500', 'Something went wrong', 'Please try again shortly.'],
};
export async function route() {
  active?.abort(); active = new AbortController();
  const signal = active.signal;
  const root = document.querySelector('main');
  const filters = document.querySelector('#filters');
  root.replaceChildren(); filters.replaceChildren(); root.className = 'live-main ui-page';
  const [path, query = ''] = location.hash.slice(1).split('?');
  const [name = 'near', id, part] = (path || 'near').split('/');
  // As in Assignment 1, event, group and form pages highlight no menu entry.
  // Signed out, pages that need an account show the login form, which belongs to Profile.
  const section = ['genre', 'artist'].includes(name) ? 'discover'
    : name === 'login' || (!currentUser() && (accountPages.includes(name) || (name === 'group' && ['requests', 'message'].includes(part)))) ? 'profile' : name;
  document.querySelectorAll('.live-nav a').forEach(a => a.hash === `#${section}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.title = 'Bassline';
  document.querySelector('#site-search').value = name === 'discover' ? new URLSearchParams(query).get('q') || '' : '';
  const loading = message('Loading…'); loading.classList.add('ui-loading'); root.append(loading);
  try {
    if (name === 'near') await near(root, filters, signal);
    else if (name === 'discover') await discover(root, new URLSearchParams(query).get('q'), signal);
    else if (name === 'event' && /^\d+$/.test(id)) {await eventDetail(root, id, signal); if (!signal.aborted) accounts.participation(root, id, signal);}
    else if (name === 'genre' && /^[-\w]+$/.test(id)) await genre(root, id, signal, part);
    else if (name === 'artist' && /^\d+$/.test(id)) await artist(root, id, signal);
    else if (name === 'login' || name === 'register') await accounts.login(root, name === 'register', signal);
    else if (name === 'profile') await accounts.profile(root, signal);
    else if (name === 'moderation') await moderation(root, signal);
    else if (name === 'my-events') await accounts.myEvents(root, signal);
    else if (name === 'create-event' || name === 'edit-event') await accounts.eventForm(root, name === 'edit-event' ? id : null, signal);
    else if (name === 'event-references' && /^\d+$/.test(id)) await listeningLinks(root, id, signal);
    else if (name === 'propose-venue') await accounts.proposeVenue(root, signal);
    else if (name === 'notifications') await accounts.notifications(root, signal);
    else if (name === 'groups') await groups.mine(root, signal);
    else if (name === 'event-groups' && /^\d+$/.test(id)) await groups.eventGroups(root, id, signal);
    else if (name === 'group' && /^\d+$/.test(id)) await groups.detail(root, id, signal);
    else if (name === 'create-group') await groups.groupForm(root, id, null, signal);
    else if (name === 'edit-group') await groups.groupForm(root, null, id, signal);
    else root.append(statusPage(...statusPages[404]));
  } catch (error) {
    if (!signal.aborted) root.replaceChildren(statusPage(...(statusPages[error.status] || ['!', 'Unable to load this page', error.message])));
  } finally {
    loading.remove();
    const title = !signal.aborted && root.querySelector('h1:not(.sr-only)')?.textContent;
    if (title) document.title = `${title} · Bassline`;
  }
}
document.querySelector('#search').addEventListener('submit', event => {
  event.preventDefault(); location.hash = `discover?${new URLSearchParams(new FormData(event.currentTarget))}`;
});
window.addEventListener('hashchange', route);
window.addEventListener('sessionchange', () => {
  accounts.accountMenu();
  // Abort protected reads/polling and discard private DOM immediately on expiry/logout.
  active?.abort(); document.querySelector('main').replaceChildren();
  if (location.hash !== '#login' && location.hash !== '#register') route();
});
const slow = 'Loading… This can take up to two minutes after a quiet spell.';
const notice = message(slow);
notice.classList.add('ui-slow'); notice.hidden = true; document.body.append(notice);
window.addEventListener('waitingchange', event => {
  // The page's own loading line says it; a submitted form has none, so it gets the corner notice.
  const line = document.querySelector('.ui-loading');
  if (line) line.textContent = event.waiting ? slow : 'Loading…';
  notice.hidden = !event.waiting || Boolean(line);
});
// The skip link points at #main-content, which the router would read as a page name; focus main instead.
document.querySelector('.skip-link')?.addEventListener('click', event => {
  event.preventDefault();
  document.querySelector('#main-content')?.focus();
});
// Start both services now, so they are likely ready before the first action that needs them.
wake('discovery'); wake('groups');
accounts.accountMenu();
route();
