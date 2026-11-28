import {api, base, currentUser, session} from './api.js';
import {collectionBoard} from './collection.js';
import {el, link, external, button, heading, message, date, page, emptyPanel, icon, styled, accent, initial, ready, reload} from './dom.js';
import {cards} from './discovery.js';
import {showPicture} from './pictures.js';
import {showPhoto} from './groups.js';
import {formPage, gridFormPage, row, input, textarea, select, dateTimeRow, submitRow, postForm, wireForm} from './forms.js';

export {formPage} from './forms.js';

// Signed-out visitors get the login form in place, and land on the page they asked for once signed in.
export function requireAccount(root) {
  if (currentUser()) return true;
  loginForm(root);
  return false;
}
const section = (id, title, action, ...children) => el('section', {class: 'grp-section', 'aria-labelledby': id},
  el('div', {class: 'grp-section-head'}, el('h2', {id}, title), action), ...children);
const day = (value, zone, options) => new Intl.DateTimeFormat('en-GB', {timeZone: zone, ...options}).format(new Date(value)).replace('Sept', 'Sep');
const ended = event => new Date(event.ends_at) < new Date();
export function accountMenu() {
  const account = document.querySelector('#account');
  const user = currentUser();
  account.replaceChildren(...(user ? [el('form', {onsubmit: async event => {
    event.preventDefault();
    let failure;
    try {await api('discovery', '/api/auth/logout/', {method: 'POST', data: {}, quick: true});}
    catch (error) {failure = error.message;}
    finally {session(); location.hash = 'login'; if (failure) account.append(message(`Signed out here. Server revocation failed: ${failure} The credential expires within 15 minutes.`));}
  }}, el('button', {}, 'Log out'))] : [link('Log in', '#login'), link('Create account', '#register')]));
}

async function signIn(fields, signal) {
  const credential = await api('discovery', '/api/auth/token/', {method: 'POST', data: fields, signal});
  // Resolve identity before publishing the session to other screens.
  const person = await api('discovery', '/api/auth/identity/', {authToken: credential.token, signal});
  if (signal?.aborted) return;
  const asked = !['#login', '#register'].includes(location.hash);
  session(credential.token, person); // A page that asked for sign-in is drawn again by the session change.
  if (!asked) location.hash = 'profile';
}
function loginForm(root, signal) {
  const form = postForm([
    row('Username:', input('username', 'text', {required: true, maxlength: 150, autocomplete: 'username', autocapitalize: 'none'})),
    row('Password:', input('password', 'password', {required: true, autocomplete: 'current-password'})),
    el('button', {type: 'submit'}, 'Log in'),
  ], data => signIn(Object.fromEntries(data), signal));
  root.append(formPage('Log in', '', form,
    el('p', {class: 'form-alt'}, 'New here? ', link('Create an account', '#register', {class: 'btn btn-ghost btn-sm'}))));
}

const socialHelp = ['Links only for now. Nothing is connected to or read from these accounts.', 'e.g. https://open.spotify.com/user/…',
  'e.g. https://music.apple.com/profile/…', 'e.g. https://soundcloud.com/…'];
function profileRows(user, emailHelp, nameHelp) {
  const optional = {tag: 'Optional'};
  return [
    row('Display name', input('display_name', 'text', {maxlength: 80, value: user.display_name}), {...optional, help: nameHelp}),
    row('Bio', textarea('bio', user.bio, {rows: 3, maxlength: 280}), {...optional, help: 'A line or two about you and the music you like.'}),
    row('Email', input('email', 'email', {maxlength: 254, value: user.email}), {...optional, help: emailHelp}),
    ...[['Instagram', 'instagram_url'], ['Spotify', 'spotify_url'], ['Apple Music', 'apple_music_url'], ['SoundCloud', 'soundcloud_url']]
      .map(([label, name], i) => row(label, input(name, 'url', {maxlength: 2048, value: user[name]}), {...optional, help: socialHelp[i]})),
  ];
}
export async function login(root, register, signal) {
  if (!register) {loginForm(root, signal); return;}
  const required = {tag: 'Required'};
  const form = postForm([
    row('Username', input('username', 'text', {required: true, maxlength: 150, autocomplete: 'username', autocapitalize: 'none'}), {...required, help: 'Letters, digits and @ . + - _ only. This is how people find you.'}),
    row('Password', input('password1', 'password', {required: true, autocomplete: 'new-password'}), {...required, help: 'At least 8 characters. Not a common password, not only numbers, and not too similar to your username.'}),
    row('Password confirmation', input('password2', 'password', {required: true, autocomplete: 'new-password'}), {...required, help: 'Type the same password again.'}),
    profileRows({}, 'Private. Email recovery is not available yet.', 'Shown instead of your username.'),
  ], async data => {
    const fields = Object.fromEntries(data);
    await api('discovery', '/api/auth/register/', {method: 'POST', data: fields, signal});
    if (!signal.aborted) await signIn({username: fields.username, password: fields.password1}, signal);
  }, {actions: submitRow('Create account')});
  root.append(gridFormPage('Create account', 'Only the username and password are needed. Everything marked Optional can be added later from your profile.', form));
}

export async function profile(root, signal) {
  if (!requireAccount(root)) return;
  const user = await api('discovery', '/api/account/', {signal});
  if (signal.aborted) return;
  ready(root);
  if (location.hash.startsWith('#profile/edit')) {settings(root, user, signal); return;}
  const name = user.display_name || user.username;
  const links = [['Instagram', 'instagram', user.instagram_url], ['Spotify', 'spotify', user.spotify_url],
    ['Apple Music', 'apple-music', user.apple_music_url], ['SoundCloud', 'soundcloud', user.soundcloud_url]].filter(([, , url]) => url);
  const socials = links.map(([label, symbol, url]) => {
    const item = external('', url);
    item.setAttribute('aria-label', label); item.setAttribute('title', label); item.append(icon(symbol));
    return el('li', {}, item);
  });
  const totals = ['Followed events', 'Events attended', 'Groups joined'].map(label => [label, el('dd', {}, '–')]);
  const groups = el('div'), next = el('div');
  const board = el('aside', {class: 'profile-board'});
  const portrait = styled(el('span', {class: 'profile-avatar'}, el('span', {'aria-hidden': 'true'}, initial(name))), {'--hue': (Number(user.id) * 67 + 23) % 360});
  showPicture(portrait, user.avatar, 'Your profile picture');
  const layout = page(heading('Profile'),
    el('div', {class: 'profile-split'},
      el('div', {class: 'profile-left'},
        el('section', {class: 'profile-card', 'aria-label': 'About you'},
          portrait,
          el('div', {class: 'profile-main'}, el('h2', {}, name), el('p', {class: 'profile-handle'}, `@${user.username}`, user.date_joined && ` · Member since ${day(user.date_joined, 'UTC', {month: 'long', year: 'numeric'})}`),
            user.bio ? el('p', {class: 'profile-bio'}, user.bio) : el('p', {class: 'profile-bio is-empty'}, 'Add a short bio so people in your groups know what you listen to.'),
            el('div', {class: 'profile-links'}, el('ul', {class: 'dj-social', 'aria-label': 'Your music profiles'}, socials),
              !socials.length && el('span', {class: 'profile-hint'}, 'Connect Instagram, Spotify, Apple Music or SoundCloud.'))),
          el('div', {class: 'profile-actions'}, link('Edit profile', '#profile/edit', {class: 'btn btn-primary btn-sm'}),
            user.can_moderate && link('Review venues and reports', '#moderation', {class: 'btn btn-ghost btn-sm'}))),
        el('dl', {class: 'profile-stats', 'aria-label': 'Your totals'}, totals.map(([label, value]) => el('div', {}, el('dt', {}, label), value))),
        el('div', {class: 'profile-columns'},
          section('mygroups-heading', 'Groups', link('All my groups', '#groups', {class: 'profile-more'}), groups),
          section('nextup-heading', 'Next up', link('All my events', '#my-events', {class: 'profile-more'}), next))),
      board));
  layout.classList.add('profile-page');
  root.append(layout);
  await Promise.all([nextUp(next, signal), myGroups(groups, signal, count => {totals[2][1].textContent = count;}),
    collectionBoard(board, signal, (followed, attended) => {totals[0][1].textContent = followed; totals[1][1].textContent = attended;})]);
}
function settings(root, user, signal) {
  const form = postForm(profileRows(user, 'Optional and private. Email recovery is not available yet.', ''), async data => {
    const saved = await api('discovery', '/api/account/', {method: 'PUT', data: Object.fromEntries(data), signal});
    const person = currentUser();
    if (person) person.display_name = saved.display_name || saved.username;
    accountMenu();
    if (!signal.aborted) location.hash = 'profile';
  }, {actions: submitRow('Save')});
  root.append(gridFormPage('Edit profile', '', el('p', {}, link('← Back to your profile', '#profile')), form));
}

// Artwork is shown only once it has loaded, so a missing file leaves the plain tile.
export function poster(event, show) {
  const path = event.demo_poster;
  const bundled = path && !path.startsWith('/') && !path.split('/').includes('..') && /^[a-zA-Z0-9_./-]+$/.test(path) ? `assets/${path}` : '';
  const source = event.has_poster ? `${base('discovery')}/api/events/${Number(event.id)}/poster/` : bundled;
  if (!source) return;
  const image = new Image();
  image.onload = () => show(source, image, !event.has_poster);
  image.src = source;
}
// Each part of the profile loads on its own, so a failure (Groups being down, say) leaves the rest usable.
async function myGroups(root, signal, onCount) {
  let data;
  try {data = await api('groups', '/api/groups/mine/', {signal});}
  catch (error) {if (!signal.aborted) root.replaceChildren(message(error.message)); return;}
  if (signal.aborted) return;
  onCount(data.groups.length);
  if (!data.groups.length) {root.replaceWith(emptyPanel('No groups yet.', 'Join one from an event page.', null, true)); return;}
  root.replaceWith(el('ul', {class: 'profile-tiles profile-tiles--groups'}, data.groups.slice(-3).reverse().map(group => {
    const art = el('span', {class: 'profile-tile-art'}, el('span', {class: 'profile-tile-letter', 'aria-hidden': 'true'}, initial(group.name)));
    // As in Assignment 1, a group's own photo takes the place of its event's poster.
    let photo = false;
    showPhoto(group, {alt: ''}, image => {photo = true; art.style.backgroundImage = ''; art.replaceChildren(image);});
    const tile = styled(el('a', {class: 'profile-tile profile-tile--group', href: `#group/${group.id}`}, art,
      el('span', {class: 'profile-tile-body'}, el('strong', {}, group.name), el('small', {}, group.event_title))), {'--event-accent': accent()});
    api('discovery', `/api/events/${group.event_id}/content/`, {signal, quick: true}).then(event => {
      styled(tile, {'--event-accent': accent(event)});
      poster(event, source => {if (!photo) {art.style.backgroundImage = `url("${source}")`; art.replaceChildren();}});
    }).catch(() => { /* The plain tile stays. */ });
    return el('li', {}, tile);
  })));
}
async function nextUp(root, signal) {
  let data;
  try {data = await api('discovery', '/api/my-events/', {signal});}
  catch (error) {if (!signal.aborted) root.replaceChildren(message(error.message)); return;}
  if (signal.aborted) return;
  const coming = data.followed.filter(event => !ended(event)).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)).slice(0, 12);
  root.replaceWith(coming.length ? el('ol', {class: 'np', tabindex: 0, 'aria-label': 'Next up'}, coming.map(event => {
    const zone = event.venue.timezone;
    return styled(el('li', {class: 'np-item'}, el('span', {class: 'np-dot', 'aria-hidden': 'true'}),
      el('a', {class: 'np-card', href: `#event/${event.id}`},
        el('span', {class: 'np-date'}, el('b', {}, day(event.starts_at, zone, {day: 'numeric'})), el('small', {}, day(event.starts_at, zone, {month: 'short'}))),
        el('span', {class: 'np-main'}, el('strong', {}, event.title), el('small', {}, `${event.venue.name} · ${day(event.starts_at, zone, {weekday: 'short'})}`)))),
    {'--event-accent': accent(event)});
  })) : emptyPanel('Nothing coming up.', 'Follow events to see them here.', null, true));
}

export async function myEvents(root, signal) {
  if (!requireAccount(root)) return;
  const data = await api('discovery', '/api/my-events/', {signal});
  if (signal.aborted) return;
  ready(root);
  const followed = section('followed-heading', 'Followed events', false, data.followed.length ? cards(data.followed)
    : emptyPanel('No followed events yet.', 'Follow an event to get a heads-up if its venue, time or status changes.', link('Explore nearby', '#near', {class: 'btn btn-primary'})));
  followed.classList.add('side-first');
  const listings = data.owned.length ? el('ul', {class: 'grp-req-list'}, data.owned.slice(0, 24).map(event => {
    const past = ended(event), status = event.cancelled ? 'Cancelled' : past ? 'Past' : '';
    return el('li', {}, styled(el('a', {class: `grp-req grp-req--genre${status ? ' is-muted' : ''}`, href: `#event/${event.id}`},
      el('span', {class: 'grp-req-main'}, el('strong', {}, event.title), el('small', {}, `${event.venue.name} · ${date(event.starts_at, event.venue.timezone, {year: undefined, hour: undefined, minute: undefined})}`)),
      status && el('span', {class: 'grp-status grp-status--cancelled'}, status)), {'--event-accent': accent(event)}));
  })) : emptyPanel('No listings yet.', 'Share a night you\'re putting on and it will show up on the map and in Discover.', null, true);
  const owned = el('section', {class: 'side-panel', 'aria-labelledby': 'listings-heading'},
    el('div', {class: 'grp-section-head'}, el('h2', {id: 'listings-heading'}, 'Your listings'), link('List an event +', '#create-event', {class: 'btn btn-primary btn-sm grp-section-action'})),
    listings);
  const layout = page(heading('My events'), el('div', {class: 'side-layout'}, el('div', {class: 'side-main'}, followed), el('aside', {class: 'side-aside'}, owned)));
  layout.classList.add('grp-mine');
  root.append(layout);
}

export function action(label, callback, confirmText = '', style = '') {
  const status = message(''); status.hidden = true;
  const control = button(label, async () => {
    if (confirmText && !window.confirm(confirmText)) return;
    control.disabled = true; status.hidden = false; status.textContent = 'Saving…';
    try {await callback(); status.textContent = 'Saved.';}
    catch (error) {status.textContent = error.message;}
    finally {control.disabled = false;}
  }, {class: style || null});
  return el('div', {class: 'ui-action'}, control, status);
}
// Assignment 1's plain buttons: the page is drawn again on success, and only a failure is reported.
function plainAction(label, callback, {confirmText = '', style = null} = {}) {
  const status = el('p', {class: 'ui-form-status', role: 'status'});
  const control = button(label, async () => {
    if (confirmText && !window.confirm(confirmText)) return;
    control.disabled = true; status.textContent = '';
    try {await callback();}
    catch (error) {status.textContent = error.message; control.disabled = false;}
  }, {class: style});
  return [control, status];
}
const cancelText = 'Cancel this event? It will be removed from upcoming results.';

export async function eventForm(root, id, signal) {
  if (!requireAccount(root)) return;
  const [data, genres, artists, mine] = await Promise.all([
    api('discovery', id ? `/api/event-form/${id}/` : '/api/event-form/', {signal}),
    api('discovery', '/api/genres/', {signal}), api('discovery', '/api/artists/', {signal}),
    id ? api('discovery', '/api/my-events/', {signal}) : {owned: []},
  ]);
  if (signal.aborted) return;
  ready(root);
  const initialData = data.initial;
  const names = new Map(genres.categories.map(item => [item.id, item.name]));
  const when = 'Enter the local date and time at the selected venue. Changing venue interprets these values in the new venue\'s timezone. Ambiguous or nonexistent daylight-saving times require a different time.';
  const open = mine.owned.some(event => String(event.id) === String(id) && !event.cancelled);
  const cancel = open && plainAction('Cancel event', async () => {
    await api('discovery', `/api/events/${id}/cancel/`, {method: 'POST', data: {}, signal});
    if (!signal.aborted) location.hash = `event/${id}`;
  }, {confirmText: cancelText, style: 'btn-danger'});
  const form = postForm([
    row('Venue:', select('venue', [['', '---------'], ...data.venues.map(venue => [venue.id, venue.name])], initialData.venue, {required: true})),
    row('Title:', input('title', 'text', {required: true, maxlength: 200, value: initialData.title})),
    row('Description:', textarea('description', initialData.description, {required: true})),
    dateTimeRow('Start (venue local time):', 'starts_at', initialData.starts_at, when),
    dateTimeRow('End (venue local time):', 'ends_at', initialData.ends_at, when),
    row('Ticket url:', input('ticket_url', 'url', {value: initialData.ticket_url, maxlength: 2048})),
    row('Categories:', select('categories', genres.categories.map(item => [item.id, item.name]), initialData.categories || [], {multiple: true, required: true})),
    row('Tags:', select('tags', genres.tags.map(item => [item.id, item.name, {'data-category': item.category_id}]), initialData.tags || [], {multiple: true, 'data-filter-by': 'id_categories', 'data-multi-picker': 'tags'})),
    row('Artists / DJs:', select('performers', artists.artists.map(item => [item.id, item.name, {'data-genres': item.category_ids.map(key => names.get(key)).filter(Boolean).join('|')}]), initialData.performers || [], {multiple: true, size: 8, 'data-multi-picker': 'artists and DJs'}),
      {help: 'Search or filter by genre, then click as many as you like.'}),
  ], async fields => {
    const values = {};
    for (const name of ['venue', 'title', 'description', 'ticket_url']) values[name] = fields.get(name);
    for (const name of ['starts_at', 'ends_at']) values[name] = `${fields.get(`${name}_0`)}T${fields.get(`${name}_1`)}`;
    for (const name of ['categories', 'tags', 'performers']) values[name] = fields.getAll(name).map(Number);
    const result = await api('discovery', id ? `/api/event-form/${id}/` : '/api/event-form/', {method: id ? 'PUT' : 'POST', data: values, signal});
    // An event at a venue still awaiting review has no public page yet.
    const shown = await api('discovery', `/api/events/${result.id}/content/`, {signal}).then(() => true, () => false);
    if (!signal.aborted) location.hash = shown ? `event/${result.id}` : 'my-events';
  }, {actions: submitRow('Save', cancel)});
  root.append(gridFormPage(id ? 'Edit event' : 'List an event', 'Choose an existing approved venue or propose a new venue first. Pending locations stay off the public map.',
    el('p', {}, link('Propose a new venue', '#propose-venue')), form));
  wireForm();
}

export async function proposeVenue(root, signal) {
  if (!requireAccount(root)) return;
  const form = postForm([
    row('Name:', input('name', 'text', {required: true, maxlength: 160})),
    row('Address:', textarea('address')),
    row('Latitude:', input('latitude', 'number', {step: '0.000001', min: -90, max: 90, required: true})),
    row('Longitude:', input('longitude', 'number', {step: '0.000001', min: -180, max: 180, required: true})),
    row('Timezone:', input('timezone', 'text', {required: true, maxlength: 64}), {help: 'IANA timezone, for example Europe/Paris. Events use this location\'s local time.'}),
  ], async fields => {
    await api('discovery', '/api/venues/propose/', {method: 'POST', data: Object.fromEntries(fields), signal});
    if (!signal.aborted) location.hash = 'create-event';
  }, {actions: submitRow('Save')});
  root.append(gridFormPage('Propose a venue', 'New locations require admin review before events appear publicly.', form));
}

export async function notifications(root, signal) {
  if (!requireAccount(root)) return;
  const query = new URLSearchParams(location.hash.split('?')[1] || '');
  const unread = query.get('unread') === '1';
  const tab = (label, href, active, count) => el('a', {class: `note-tab${active ? ' is-active' : ''}`, href, role: 'tab', 'aria-selected': String(active)}, label, count > 0 && el('span', {class: 'note-count'}, count));
  const tabs = el('div', {class: 'note-tabs', role: 'tablist', 'aria-label': 'Filter notifications'});
  const list = el('div', {}, message('Loading…')), problems = el('div');
  const layout = page(heading('Notifications'), tabs, problems, list);
  layout.classList.add('grp-mine');
  ready(root); root.append(layout);
  // Failure is local to each domain's inbox; Discovery notifications remain usable when Groups is down.
  const inboxes = await Promise.all(['discovery', 'groups'].map(async service => {
    try {return (await api(service, '/api/notifications/', {signal})).notifications.map(note => ({...note, service}));}
    catch (error) {if (!signal.aborted) problems.append(message(error.message)); return null;}
  }));
  if (signal.aborted) return;
  const notes = inboxes.flatMap(inbox => inbox || []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const waiting = notes.filter(note => !note.read_at);
  const mark = note => api(note.service, `/api/notifications/${note.id}/read/`, {method: 'POST', data: {}, signal});
  tabs.append(tab('All', '#notifications', !unread), tab('Unread', '#notifications?unread=1', unread, waiting.length));
  if (waiting.length) tabs.append(el('div', {class: 'note-readall'}, plainAction('Mark all as read', async () => {
    for (const note of waiting) await mark(note);
    if (!signal.aborted) reload();
  }, {style: 'btn btn-ghost btn-sm'})));
  const shown = unread ? waiting : notes;
  if (!shown.length) {
    list.replaceChildren(inboxes.some(Boolean) ? emptyPanel(unread ? 'You\'re all caught up.' : 'No notifications.', unread ? 'Nothing unread right now.' : 'Updates about events you follow and your groups will appear here.') : '');
    return;
  }
  const pages = Math.ceil(shown.length / 30), current = Math.min(Math.max(Number.parseInt(query.get('page'), 10) || 1, 1), pages);
  const turn = number => `#notifications?page=${number}${unread ? '&unread=1' : ''}`;
  list.replaceChildren(el('ul', {class: 'note-list'}, shown.slice((current - 1) * 30, current * 30).map(note => el('li', {class: `note${note.read_at ? '' : ' is-unread'}`},
    el('span', {class: 'row-icon'}, icon(note.service === 'discovery' ? 'events' : 'groups')),
    el('div', {class: 'note-main'}, el('p', {}, note.summary), el('small', {}, `${date(note.created_at, 'UTC', {weekday: undefined})} UTC`)),
    note.read_at ? el('span', {class: 'note-read'}, 'Read')
      : el('div', {}, plainAction('Mark read', async () => {await mark(note); if (!signal.aborted) reload();}, {style: 'btn btn-ghost btn-sm'}))))),
  pages > 1 ? el('nav', {class: 'pagination', 'aria-label': 'Pages'}, current > 1 && link('Previous', turn(current - 1), {class: 'btn btn-ghost btn-sm'}),
    el('span', {class: 'pg-info'}, `Page ${current} of ${pages}`), current < pages && link('Next', turn(current + 1), {class: 'btn btn-ghost btn-sm'})) : '');
}

// Event page: Follow or Unfollow beside Tickets, then the organiser's controls and Report event, as in Assignment 1.
export async function participation(root, id, signal) {
  const place = root.querySelector('#event-participation');
  if (!place || !currentUser()) return;
  if (location.hash === `#event/${id}/report`) {reportForm(root, id, signal); return;}
  let mine;
  try {mine = await api('discovery', '/api/my-events/', {signal});}
  catch (error) {if (!signal.aborted) place.append(message(error.message)); return;}
  if (signal.aborted) return;
  const has = list => list.find(event => String(event.id) === String(id));
  const verb = has(mine.followed) ? 'unfollow' : 'follow';
  root.querySelector('.event-actions')?.prepend(...plainAction(verb === 'follow' ? 'Follow event' : 'Unfollow', async () => {
    await api('discovery', `/api/events/${id}/${verb}/`, {method: 'POST', data: {}, signal});
    if (!signal.aborted) reload();
  }));
  const own = has(mine.owned);
  if (own) await ownReferences(root, id, signal);
  if (signal.aborted) return;
  if (own) place.append(el('div', {class: 'event-manage'}, link('Edit event', `#edit-event/${id}`),
    !own.cancelled && plainAction('Cancel event', async () => {
      await api('discovery', `/api/events/${id}/cancel/`, {method: 'POST', data: {}, signal});
      if (!signal.aborted) reload();
    })));
  place.append(el('p', {class: 'event-report'}, link('Report event', `#event/${id}/report`)));
}
// The organiser's Edit and Remove beside each of the event's own references, and the link that adds one.
async function ownReferences(root, id, signal) {
  const add = root.querySelector('#event-add-reference');
  if (add) add.hidden = false;
  const listed = root.querySelectorAll('.event-organiser-links .card');
  if (!listed.length) return;
  const path = `/api/events/${id}/references/`;
  let references;
  try {({references} = await api('discovery', path, {signal}));} catch {return;}
  if (signal.aborted || references.length !== listed.length) return;
  references.forEach((reference, i) => listed[i].append(link('Edit', `#event-references/${id}/${reference.id}`), ' ',
    el('span', {class: 'inline'}, plainAction('Remove reference', async () => {
      await api('discovery', `${path}${reference.id}/delete/`, {method: 'POST', data: {}, signal});
      if (!signal.aborted) reload();
    }))));
}
function reportForm(root, id, signal) {
  const form = postForm([
    row('Reason:', select('reason', [['', '---------'], ['incorrect_information', 'Incorrect information'], ['spam_scam', 'Spam or scam'], ['safety_concern', 'Safety concern'], ['other', 'Other']], '', {required: true})),
    row('Explanation:', textarea('explanation', '', {maxlength: 2000})),
  ], async fields => {
    await api('discovery', `/api/events/${id}/report/`, {method: 'POST', data: Object.fromEntries(fields), signal});
    if (!signal.aborted) location.hash = `event/${id}`;
  }, {actions: submitRow('Save')});
  root.replaceChildren(formPage('Report event', '', form));
}
