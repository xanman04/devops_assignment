import {api, base, currentUser} from './api.js';
import {el, link, heading, date, page, backLink, emptyPanel, avatar, styled, accent, initial, ready, reload} from './dom.js';
import {requireAccount} from './accounts.js';
import {pictures} from './pictures.js';

// Markup, classes and wording follow Assignment 1's templates/groups/*.html; assets/live.css styles them.
const when = (value, zone) => date(value, zone, {year: undefined});
const stamp = (value, zone) => date(value, zone, {weekday: undefined, year: undefined});
const isFull = group => group.member_count >= group.capacity;
const mode = group => el('span', {class: `go-mode go-mode--${group.joining_mode}`}, group.joining_mode === 'public' ? 'Open' : 'Private');
const joined = group => isFull(group) ? 'Full' : `${group.member_count} of ${group.capacity} joined`;
const dotItems = (count, capacity) => Array.from({length: Math.min(capacity, 12)}, (_, index) => el('i', {class: index < count ? 'on' : null}));
const dots = group => el('span', {class: 'grp-dots', 'aria-hidden': 'true'}, dotItems(group.member_count, group.capacity));
const note = (text, kind = '') => el('p', {class: kind ? `grp-note grp-note--${kind}` : 'grp-note'}, text);
const slim = (title, text = '') => emptyPanel(title, text, null, true);
const section = (id, title, ...children) => el('section', {class: 'grp-section', 'aria-labelledby': id}, el('div', {class: 'grp-section-head'}, el('h2', {id}, title)), ...children);
const allowed = permission => currentUser()?.permissions?.some(p => ['groups.*', permission].includes(p));
const isManager = group => Boolean(currentUser()) && (group.owner_id === currentUser().id || allowed('groups.change_attendancegroup'));
const statusNames = {pending: 'Pending', approved: 'Approved offer', rejected: 'Rejected', accepted: 'Accepted', cancelled: 'Cancelled'};
const status = (value, label = statusNames[value] || value) => el('span', {class: `grp-status grp-status--${value}`}, label);

// A one-button form, as in Assignment 1. A refusal from the service is shown beside it.
function post(label, style, run, {className = '', before = [], attrs = {}} = {}) {
  const submit = el('button', {class: style || null, ...attrs}, label);
  const form = el('form', {class: className || null}, before, submit);
  let failure;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    failure?.remove(); submit.disabled = true;
    try {await run(form);}
    catch (error) {
      failure = note(error.message, 'bad'); failure.setAttribute('role', 'alert');
      if (form.isConnected) form.after(failure);
    } finally {submit.disabled = false;}
  });
  return form;
}

// Assignment 1's popup before someone leaves one group to join another for the same event.
function askSwitch(name, signal) {
  return new Promise(resolve => {
    const before = document.activeElement;
    const no = el('button', {type: 'button', class: 'cropper-cancel'}, 'Stay in my group');
    const yes = el('button', {type: 'button', class: 'cropper-use'}, 'Leave and join');
    const text = el('p', {class: 'cropper-hint'}, `To join this group you must leave "${name}", your current group for this event. Do you want to continue?`);
    text.style.fontSize = '0.9375rem';
    const overlay = el('div', {class: 'cropper', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'switch-title'},
      el('div', {class: 'cropper-panel'}, el('h2', {id: 'switch-title'}, 'Leave your current group?'), text, el('div', {class: 'cropper-actions'}, no, yes)));
    const done = answer => {overlay.remove(); document.removeEventListener('keydown', onKey, true); before?.focus?.(); resolve(answer);};
    const onKey = event => {if (event.key === 'Escape') {event.preventDefault(); done(false);}};
    no.addEventListener('click', () => done(false));
    yes.addEventListener('click', () => done(true));
    overlay.addEventListener('pointerdown', event => {if (event.target === overlay) done(false);});
    document.addEventListener('keydown', onKey, true);
    signal.addEventListener('abort', () => {if (overlay.isConnected) done(false);}, {once: true});
    document.body.append(overlay);
    no.focus();
  });
}

// Genre colour, venue and poster belong to Discovery and only decorate a group page, so they never hold it up.
async function eventInfo(id, signal) {
  try {return await api('discovery', `/api/events/${id}/content/`, {signal, quick: true});}
  catch (error) {return error.message === 'Record not found.' ? {missing: true} : null;}
}
// A poster replaces the letter only after it has loaded, so a missing file never leaves an empty card.
function showPoster(art, info) {
  const path = info.demo_poster;
  const safe = path && !path.startsWith('/') && !path.split('/').includes('..') && /^[a-zA-Z0-9_./-]+$/.test(path);
  const source = info.has_poster ? `${base('discovery')}/api/events/${Number(info.id)}/poster/` : safe ? `assets/${path}` : '';
  if (!source) return;
  const image = new Image();
  image.onload = () => {art.style.backgroundImage = `url("${source}")`; art.querySelector('.grp-card-letter')?.remove();};
  image.src = source;
}

// A group's bundled demo picture takes its letter's place once it has loaded, so a missing file leaves the letter.
export function showPhoto(group, attrs, place) {
  if (!/^demo\/groups\/[a-z0-9-]+\.webp$/.test(group.bundled_photo || '')) return;
  const image = el('img', attrs);
  image.addEventListener('load', () => place(image), {once: true});
  image.src = `assets/${group.bundled_photo}`;
}
const shorten = text => text.length > 110 ? `${text.slice(0, 109)}…` : text;
export function groupRows(groups) {
  const letter = group => {
    const node = el('span', {class: 'go-avatar go-avatar-letter', 'aria-hidden': 'true'}, initial(group.name));
    showPhoto(group, {class: 'go-avatar', alt: ''}, image => node.replaceWith(image));
    return node;
  };
  return el('ul', {class: 'go-list'}, groups.map(group => el('li', {}, el('a', {class: 'go-row', href: `#group/${group.id}`}, letter(group),
    el('span', {class: 'go-main'}, el('strong', {}, group.name), el('span', {class: 'go-desc'}, shorten(group.description))),
    el('span', {class: 'go-meta'}, mode(group), el('span', {class: 'go-spots'}, joined(group))),
    el('span', {class: 'go-arrow', 'aria-hidden': 'true'}, '→')))));
}
// Assignment 1 listed the groups on the event page; this address stays as the fallback that needs no Discovery.
export async function eventGroups(root, id, signal) {
  const data = await api('groups', `/api/events/${id}/groups/`, {signal});
  if (signal.aborted) return;
  ready(root);
  const first = data.groups[0];
  const masthead = heading('Go together', first ? `${first.event_title} · ${when(first.event_starts_at)}` : '');
  const layout = styled(page(backLink(`#event/${id}`), masthead, el('section', {class: 'event-lower-section'},
    el('div', {class: 'event-group-heading'}, el('div', {class: 'event-section-heading'}, el('h2', {}, 'Attending alone?')),
      currentUser() && link('Create a group +', `#create-group/${id}`, {class: 'event-group-create'})),
    data.groups.length ? groupRows(data.groups) : el('p', {class: 'go-empty'}, 'No groups yet. You can be the first to start one.'))), {'--event-accent': accent()});
  root.append(layout);
  const info = await eventInfo(id, signal);
  if (signal.aborted || !info || info.missing) return;
  styled(layout, {'--event-accent': accent(info)});
  masthead.querySelector('p')?.remove();
  masthead.append(el('p', {}, `${info.title} · ${when(info.starts_at, info.venue.timezone)} · ${info.venue.name}`));
}

function groupCard(group) {
  const art = el('span', {class: 'grp-card-art'}, el('span', {class: 'grp-card-letter', 'aria-hidden': 'true'}, initial(group.name)),
    group.owner_id === currentUser().id && el('span', {class: 'grp-badge grp-card-role'}, 'Owner'));
  showPhoto(group, {alt: ''}, image => {art.querySelector('.grp-card-letter')?.remove(); art.prepend(image);});
  const time = el('span', {class: 'grp-card-when'}, when(group.event_starts_at));
  const card = styled(el('a', {class: 'grp-card', href: `#group/${group.id}`}, art, el('span', {class: 'grp-card-body'},
    el('strong', {}, group.name), el('span', {class: 'grp-card-event'}, group.event_title), time,
    el('span', {class: 'grp-card-foot'}, dots(group), el('span', {}, joined(group)), mode(group)))), {'--event-accent': accent()});
  return {node: card, decorate(info) {
    styled(card, {'--event-accent': accent(info)});
    showPoster(art, info);
    const past = new Date(info.ends_at) < new Date();
    time.textContent = when(group.event_starts_at, info.venue.timezone) + (info.cancelled ? ' · Cancelled' : past ? ' · Past' : '');
    card.classList.toggle('is-muted', Boolean(info.cancelled || past));
  }};
}
function sentRow(request) {
  const about = el('small'), face = avatar(request.group_id, request.group_name);
  showPhoto(request, {alt: ''}, image => face.replaceChildren(image));
  const row = styled(el('a', {class: 'grp-req grp-req--genre', href: `#group/${request.group_id}`}, face,
    el('span', {class: 'grp-req-main'}, el('strong', {}, request.group_name), about),
    request.status === 'approved' && el('span', {class: 'grp-req-cta'}, 'Open to accept →'), status(request.status)), {'--event-accent': accent()});
  return {node: row, decorate(info) {
    styled(row, {'--event-accent': accent(info)});
    about.textContent = `${info.title} · ${when(info.starts_at, info.venue.timezone)}`;
  }};
}
const applicant = request => request.applicant_name || `Applicant #${request.applicant_id}`;
function receivedRow(request, group) {
  const row = styled(el('a', {class: 'grp-req grp-req--genre', href: `#group/${group.id}/requests`}, avatar(request.applicant_id, applicant(request), true),
    el('span', {class: 'grp-req-main'}, el('strong', {}, applicant(request)), el('small', {}, `${group.name} · ${group.event_title}`)),
    el('span', {class: 'grp-req-cta'}, 'Review →')), {'--event-accent': accent()});
  return {node: row, decorate(info) {styled(row, {'--event-accent': accent(info)});}};
}
export async function mine(root, signal) {
  if (!requireAccount(root)) return;
  const data = await api('groups', '/api/groups/mine/', {signal});
  const owned = data.groups.filter(group => group.owner_id === currentUser()?.id);
  const results = await Promise.allSettled(owned.map(group => api('groups', `/api/groups/${group.id}/requests/`, {signal})));
  if (signal.aborted || !currentUser()) return;
  ready(root);
  const infos = new Map();
  const decorated = (item, eventId) => {
    if (!infos.has(eventId)) infos.set(eventId, eventInfo(eventId, signal));
    infos.get(eventId).then(info => {if (!signal.aborted && info && !info.missing) item.decorate(info);});
    return item.node;
  };
  const groups = [...data.groups].reverse().slice(0, 24), requests = data.requests.slice(0, 24);
  const received = results.flatMap((result, index) => result.status !== 'fulfilled' ? [] : result.value.requests.filter(r => r.status === 'pending').map(r => [r, owned[index]]))
    .sort((a, b) => new Date(a[0].requested_at) - new Date(b[0].requested_at)).slice(0, 12);
  const failed = results.some(result => result.status === 'rejected');
  const layout = page(el('header', {class: 'discover-masthead'}, el('h1', {}, 'Groups')), el('div', {class: 'side-layout'},
    el('div', {class: 'side-main'}, el('section', {class: 'grp-section side-first', 'aria-labelledby': 'my-groups-heading'},
      el('div', {class: 'grp-section-head'}, el('h2', {id: 'my-groups-heading'}, 'My groups')),
      groups.length ? el('div', {class: 'grp-card-grid'}, groups.map(group => decorated(groupCard(group), group.event_id)))
        : emptyPanel('No group memberships yet.', 'Open any event and use "Attending alone?" to join a group or start your own.', link('Find an event', '#discover', {class: 'btn btn-primary'})))),
    el('aside', {class: 'side-aside'}, el('section', {class: 'side-panel rq', 'aria-labelledby': 'requests-heading'},
      el('div', {class: 'grp-section-head'}, el('h2', {id: 'requests-heading'}, 'Requests')),
      el('input', {class: 'rq-radio', type: 'radio', name: 'rq-tab', id: 'rq-sent', checked: !received.length}),
      el('input', {class: 'rq-radio', type: 'radio', name: 'rq-tab', id: 'rq-received', checked: received.length > 0}),
      el('div', {class: 'rq-tabs'}, el('label', {for: 'rq-sent'}, 'Sent', requests.length > 0 && [' ', el('span', {class: 'rq-n'}, requests.length)]),
        el('label', {for: 'rq-received'}, 'Received', received.length > 0 && [' ', el('span', {class: 'note-count'}, received.length)])),
      el('div', {class: 'rq-panel rq-panel--sent'}, requests.length ? el('div', {class: 'grp-req-list'}, requests.map(request => decorated(sentRow(request), request.event_id)))
        : slim('No requests yet.', 'Private groups ask the owner before you can join. Your requests appear here.')),
      el('div', {class: 'rq-panel rq-panel--received'}, received.length > 0 && el('div', {class: 'grp-req-list'}, received.map(([request, group]) => decorated(receivedRow(request, group), group.event_id))),
        failed ? slim('Some requests could not load.', 'Please try again shortly.') : !received.length && slim('No requests to review.'))))));
  layout.classList.add('grp-mine');
  root.append(layout);
  pictures(layout, signal);
}

// Assignment 1's form card: labels above fields, errors listed at the top, one Save button.
function formCard(title, hint, rows, save, grid) {
  const errors = el('ul', {class: 'errorlist nonfield', role: 'alert', hidden: true});
  const submit = el('button', {type: 'submit'}, 'Save');
  const form = el('form', {}, errors, rows.map(([label, input]) => el('p', {}, el('label', {for: input.id}, label), input)), el('div', {class: 'form-actions'}, submit));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true; errors.hidden = true;
    try {await save(new FormData(form));}
    catch (error) {errors.replaceChildren(el('li', {}, error.message)); errors.hidden = false;}
    finally {submit.disabled = false;}
  });
  return el('section', {class: `narrow form-page${grid ? ' form-page--grid' : ''}`}, el('h1', {}, title), hint && el('p', {class: 'muted'}, hint), form);
}
export async function groupForm(root, eventId, id, signal) {
  if (!requireAccount(root)) return;
  const saved = id ? await api('groups', `/api/groups/${id}/`, {signal}) : {};
  if (signal.aborted) return;
  ready(root);
  const key = crypto.randomUUID(); // Stable across failed retries of this form.
  const choice = (value, label) => el('option', {value, selected: (saved.joining_mode || '') === value}, label);
  root.append(formCard(id ? 'Edit group' : 'Create a group', 'Groups are optional company for this event. The creator counts toward capacity. Approval does not reserve a place.', [
    ['Name:', el('input', {id: 'id_name', name: 'name', type: 'text', required: true, maxlength: 120, value: saved.name || null})],
    ['Description:', el('textarea', {id: 'id_description', name: 'description', required: true, rows: 5, maxlength: 2000}, saved.description || '')],
    ['Capacity:', el('input', {id: 'id_capacity', name: 'capacity', type: 'number', required: true, min: 1, value: saved.capacity || null})],
    ['Joining mode:', el('select', {id: 'id_joining_mode', name: 'joining_mode', required: true}, choice('', '---------'), choice('public', 'Public'), choice('approval_required', 'Approval required'))],
  ], async fields => {
    const data = Object.fromEntries(fields); data.capacity = Number(data.capacity);
    if (!id) data.event_id = Number(eventId);
    const result = await api('groups', id ? `/api/groups/${id}/edit/` : '/api/groups/', {
      method: id ? 'PUT' : 'POST', data, headers: {'Idempotency-Key': key}, signal,
    });
    location.hash = `group/${result.id}`;
  }, true));
}
async function messageForm(root, groupId, messageId, signal) {
  if (!requireAccount(root)) return;
  const data = await api('groups', `/api/groups/${groupId}/chat/`, {signal});
  if (signal.aborted) return;
  const record = data.messages.find(m => m.id === Number(messageId) && m.author_id === currentUser()?.id && !m.deleted_at);
  if (!record) throw new Error('You may edit only your own messages.');
  ready(root);
  root.append(formCard('Edit message', '', [['Message:', el('textarea', {id: 'id_body', name: 'body', required: true, rows: 1, maxlength: 4000, placeholder: 'Write a message…'}, record.body)]], async fields => {
    await api('groups', `/api/messages/${record.id}/`, {method: 'PUT', data: {body: fields.get('body')}, signal});
    location.hash = `group/${groupId}`;
  }));
}

async function requestsPage(root, id, signal) {
  if (!requireAccount(root)) return;
  const [group, requests, bans] = await Promise.all([api('groups', `/api/groups/${id}/`, {signal}),
    api('groups', `/api/groups/${id}/requests/`, {signal}), api('groups', `/api/groups/${id}/bans/`, {signal})]);
  if (signal.aborted) return;
  ready(root);
  const review = (r, approve) => post(approve ? 'Approve offer' : 'Decline', `btn ${approve ? 'btn-primary' : 'btn-ghost'} btn-sm`, async () => {
    await api('groups', `/api/requests/${r.id}/review/`, {method: 'POST', data: {approve}, signal});
    if (!signal.aborted) reload();
  });
  // An approved request that has not become a membership is still an offer.
  const label = r => r.status === 'accepted' ? 'Approved' : statusNames[r.status];
  const rows = [...requests.requests].sort((a, b) => new Date(b.requested_at) - new Date(a.requested_at) || b.id - a.id);
  const article = styled(el('article', {class: 'grp grp--narrow'}, backLink(`#group/${id}`, 'Back to group'),
    el('div', {class: 'grp-page-head'}, el('p', {class: 'event-kicker'}, 'GROUP REQUESTS'), el('h1', {}, `Requests for ${group.name}`),
      el('p', {}, 'Approving adds the person to the group straight away. If they are already in another group for this event, they get an offer to accept instead, and no place is reserved.')),
    section('req-heading', 'Join requests', rows.length ? el('ul', {class: 'grp-req-list'}, rows.map(r => el('li', {class: 'grp-req grp-req--static'},
      avatar(r.applicant_id, applicant(r), true), el('span', {class: 'grp-req-main'}, el('strong', {}, applicant(r)), el('small', {}, `Requested ${stamp(r.requested_at, 'UTC')} UTC`)),
      status(r.status, label(r)), r.status === 'pending' && el('span', {class: 'grp-req-actions'}, review(r, true), review(r, false)))))
      : slim('No requests.', 'New requests from people who want to join will show up here.')),
    section('bans-heading', 'Active bans', bans.bans.length ? el('ul', {class: 'grp-req-list'}, bans.bans.map(b => el('li', {class: 'grp-req grp-req--static'},
      avatar(b.user_id, b.display_name, true), el('span', {class: 'grp-req-main'}, el('strong', {}, b.display_name), el('small', {}, b.reason || 'No reason given')),
      el('span', {class: 'grp-req-actions'}, post('Lift ban', 'btn btn-ghost btn-sm', async () => {
        await api('groups', `/api/bans/${b.id}/lift/`, {method: 'POST', data: {}, signal});
        if (!signal.aborted) reload();
      }))))) : slim('No active bans.'))), {'--event-accent': accent()});
  root.append(article);
  pictures(article, signal);
  const info = await eventInfo(group.event_id, signal);
  if (!signal.aborted && info && !info.missing) styled(article, {'--event-accent': accent(info)});
}

function lockIcon() {
  const make = (tag, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  };
  const svg = make('svg', {class: 'live-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true'});
  svg.append(make('rect', {x: 5, y: 11, width: 14, height: 9, rx: 2.5}), make('path', {d: 'M8 11V8a4 4 0 0 1 8 0v3'}));
  return svg;
}
const chatBoard = (hint, ...children) => el('section', {class: 'grp-board', 'aria-labelledby': 'board-heading'},
  el('div', {class: 'grp-board-head'}, el('h2', {id: 'board-heading'}, 'Chat'), hint && el('span', {}, hint)), ...children);
const fact = (label, ...children) => el('div', {}, el('span', {class: 'grp-fact-label'}, label), ...children);

// #group/<id>, #group/<id>/requests and #group/<id>/message/<id> share the router's one group address.
export async function detail(root, id, signal) {
  const [, , part, partId] = location.hash.slice(1).split('?')[0].split('/');
  if (part === 'requests') return requestsPage(root, id, signal);
  if (part === 'message' && /^\d+$/.test(partId)) return messageForm(root, id, partId, signal);
  const user = currentUser();
  const [group, membership] = await Promise.all([api('groups', `/api/groups/${id}/`, {signal}),
    user ? api('groups', '/api/groups/mine/', {signal}) : {groups: [], requests: []}]);
  if (signal.aborted) return;
  const member = membership.groups.some(g => g.id === Number(id));
  const manager = isManager(group);
  ready(root);
  const total = el('span', {}, `${group.member_count}/${group.capacity}`);
  const factDots = dots(group);
  const ownerFact = el('div', {hidden: true});
  const showOwner = name => {
    ownerFact.hidden = false;
    ownerFact.replaceChildren(el('span', {class: 'grp-fact-label'}, 'OWNER'), el('span', {class: 'grp-fact-person'}, avatar(group.owner_id, name, true), el('strong', {}, name)));
  };
  if (group.owner_name) showOwner(group.owner_name);
  const eventTime = el('span', {}, when(group.event_starts_at));
  const eventLink = el('a', {class: 'grp-event', href: `#event/${group.event_id}`}, el('strong', {}, group.event_title), eventTime);
  const back = backLink(`#event/${group.event_id}`);
  const photo = el('div', {class: 'grp-photo'}, el('span', {class: 'grp-photo-letter', 'aria-hidden': 'true'}, initial(group.name)));
  showPhoto(group, {alt: 'Group photo'}, image => photo.replaceChildren(image));
  const actions = el('div', {class: 'grp-actions'});
  const body = el('div', {class: 'grp-body'});
  const article = styled(el('article', {class: 'grp'}, back,
    el('header', {class: 'grp-hero'}, photo,
      el('div', {class: 'grp-hero-copy'}, el('div', {class: 'grp-title'}, el('div', {}, el('p', {class: 'event-kicker'}, 'ATTENDANCE GROUP'), el('h1', {}, group.name)), actions), eventLink,
        el('div', {class: 'grp-desc'}, group.description),
        el('div', {class: 'grp-facts'}, fact('MEMBERS', el('strong', {}, total, ' members'), factDots),
          fact('JOINING', el('strong', {}, group.joining_mode === 'public' ? 'Public' : 'Approval required')), ownerFact))), body), {'--event-accent': accent()});

  let dot = null;
  function showActions(info) {
    actions.replaceChildren(...[
      member ? post('Leave group', 'btn btn-ghost', async () => {
        await api('groups', `/api/groups/${id}/leave/`, {method: 'POST', data: {}, signal}); location.hash = 'groups';
      }) : user ? visitorActions(group, membership, info, signal) : link('Log in to join', '#login', {class: 'btn btn-primary'}),
      manager && [link('Edit group', `#edit-group/${id}`, {class: 'btn btn-ghost'}), el('a', {class: 'btn btn-ghost btn-has-dot', href: `#group/${id}/requests`}, 'Requests and bans', dot?.cloneNode(true))],
    ].flat().filter(Boolean));
  }
  let zone = 'Europe/Paris', redraw;
  showActions(null);
  root.append(article);
  pictures(article, signal);
  eventInfo(group.event_id, signal).then(info => {
    if (!info || signal.aborted) return;
    if (info.missing) {
      eventLink.remove(); back.href = '#groups';
      body.before(el('p', {class: 'grp-banner'}, 'Event details are currently unavailable. Existing members can still coordinate here.'));
    } else {
      zone = info.venue.timezone;
      styled(article, {'--event-accent': accent(info)});
      eventTime.textContent = `${when(group.event_starts_at, zone)} · ${info.venue.name}`;
      if (info.cancelled) body.before(el('p', {class: 'grp-banner'}, 'The event is cancelled. This group stays open for members to coordinate.'));
      redraw?.();
    }
    if (info.missing || info.cancelled) showActions(info);
  });
  if (manager) api('groups', `/api/groups/${id}/requests/`, {signal}).then(data => {
    const pending = data.requests.filter(r => r.status === 'pending').length;
    if (!pending || signal.aborted) return;
    dot = el('span', {class: 'notify-dot', role: 'img', 'aria-label': `${pending} pending request${pending === 1 ? '' : 's'}`}, pending);
    actions.querySelector('.btn-has-dot')?.append(dot.cloneNode(true));
  }).catch(() => {/* The requests page reports its own failure. */});
  if (!member) {
    body.append(chatBoard('', el('div', {class: 'grp-locked'}, lockIcon(), el('strong', {}, 'Members only'), el('p', {}, 'Only current members can read or post messages.'))));
    return;
  }

  const messages = el('div', {class: 'grp-messages', role: 'log', 'aria-label': 'Group messages', 'aria-live': 'polite', tabindex: '0'}, el('div', {class: 'grp-empty'}, el('span', {}, 'Loading chat…')));
  const pill = el('button', {type: 'button', class: 'grp-new', hidden: true, onclick: () => toBottom()}, 'New messages ↓');
  const members = el('aside', {class: 'grp-members', 'aria-labelledby': 'members-heading'});
  const area = el('textarea', {id: 'id_body', name: 'body', required: true, maxlength: 4000, rows: 1, placeholder: 'Write a message…'});
  const counter = el('span', {}, '0');
  const count = el('span', {class: 'grp-count'}, counter, '/4000 characters');
  const status = el('span', {class: 'grp-send-status', role: 'status'});
  const send = el('button', {class: 'btn btn-primary'}, 'Send');
  const form = el('form', {class: 'grp-composer'}, el('label', {class: 'sr-only', for: 'id_body'}, 'Message'),
    el('div', {class: 'grp-composer-row'}, area, send), el('div', {class: 'grp-composer-bar'}, count, status));
  const fit = () => {area.style.height = 'auto'; area.style.height = `${Math.min(area.scrollHeight, 150)}px`;};
  const tally = () => {counter.textContent = area.value.length; count.classList.toggle('is-near', area.value.length >= 3800);};
  area.addEventListener('input', () => {tally(); fit();});
  const atBottom = () => messages.scrollHeight - messages.scrollTop - messages.clientHeight < 48;
  const toBottom = () => {messages.scrollTop = messages.scrollHeight; pill.hidden = true;};
  messages.addEventListener('scroll', () => {if (atBottom()) pill.hidden = true;});
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!area.value.trim()) return;
    send.disabled = true; status.textContent = '';
    try {
      await api('groups', `/api/groups/${id}/messages/`, {method: 'POST', data: {body: area.value}, signal});
      area.value = ''; tally(); fit();
      await poll(true);
    } catch {status.textContent = "Couldn't send. Check your connection and try again.";}
    finally {send.disabled = false; if (!signal.aborted) area.focus();}
  });
  body.classList.add('has-side');
  body.append(chatBoard('Coordinate plans or arrange an external group chat.', el('div', {class: 'grp-feed'}, messages, pill), form), members);
  // Only one member menu open at a time; clicking elsewhere or pressing Escape closes them.
  const closeMenus = keep => members.querySelectorAll('.grp-manage[open]').forEach(menu => {if (menu !== keep) menu.open = false;});
  document.addEventListener('click', event => closeMenus(event.target.closest?.('.grp-manage')), {signal});
  document.addEventListener('keydown', event => {if (event.key === 'Escape') closeMenus();}, {signal});

  function messageRow(m, names) {
    const own = m.author_id === user.id;
    const name = names.get(m.author_id) || 'Former member';
    return el('div', {class: `grp-msg${own ? ' grp-msg--mine' : ''}${m.deleted_at ? ' grp-msg--removed' : ''}`}, avatar(m.author_id, name, true),
      el('div', {class: 'grp-msg-main'}, el('div', {class: 'grp-msg-meta'}, el('strong', {}, name), m.author_id === group.owner_id && el('span', {class: 'grp-badge'}, 'Owner'),
        el('time', {datetime: m.created_at}, stamp(m.created_at, zone)), m.edited_at && el('span', {class: 'grp-edited'}, 'edited')),
      m.deleted_at ? el('div', {class: 'grp-bubble grp-bubble--removed'}, 'Message removed.') : el('div', {class: 'grp-bubble'}, m.body),
      !m.deleted_at && own && el('div', {class: 'grp-msg-actions'}, link('Edit', `#group/${id}/message/${m.id}`), post('Delete', '', async () => {
        await api('groups', `/api/messages/${m.id}/`, {method: 'DELETE', signal}); await poll(true);
      }))));
  }
  function memberRow(m) {
    const name = m.user__display_name;
    const remove = data => async () => {
      await api('groups', `/api/groups/${id}/members/${m.user_id}/remove/`, {method: 'POST', data: data(), signal}); await poll(true);
    };
    const reason = el('input', {id: `ban-${m.user_id}`, name: 'reason', maxlength: 2000, placeholder: 'Ban reason (optional)'});
    return el('li', {class: 'grp-member'}, avatar(m.user_id, name, true),
      el('span', {class: 'grp-member-name'}, el('strong', {}, name), m.user_id === group.owner_id && el('span', {class: 'grp-badge'}, 'Owner'), m.user_id === user.id && el('small', {}, 'You')),
      manager && m.user_id !== group.owner_id && el('details', {class: 'grp-manage'}, el('summary', {'aria-label': `Manage ${name}`}, '⋯'), el('div', {class: 'grp-manage-menu'},
        post('Remove from group', 'btn btn-ghost btn-sm', remove(() => ({}))),
        post('Ban', 'btn btn-danger btn-sm', remove(() => ({ban: true, reason: reason.value.trim()})),
          {before: [el('label', {class: 'sr-only', for: `ban-${m.user_id}`}, 'Ban reason (optional)'), reason]}))));
  }
  function draw(data) {
    const names = new Map(data.members.map(m => [m.user_id, m.user__display_name]));
    total.textContent = `${data.members.length}/${group.capacity}`;
    factDots.replaceChildren(...dotItems(data.members.length, group.capacity));
    if (names.has(group.owner_id)) showOwner(names.get(group.owner_id));
    const timeline = [...data.messages.map(m => ({at: m.created_at, node: messageRow(m, names)})),
      ...data.notices.map(n => ({at: n.created_at, node: el('div', {class: 'grp-notice'}, el('span', {}, n.text))}))]
      .sort((a, b) => new Date(a.at) - new Date(b.at));
    messages.replaceChildren(...(timeline.length ? timeline.map(item => item.node)
      : [el('div', {class: 'grp-empty'}, el('strong', {}, 'No messages yet.'), el('span', {}, 'Say hello and suggest a meeting spot.'))]));
    members.replaceChildren(el('div', {class: 'grp-board-head'}, el('h2', {id: 'members-heading'}, 'Members'), el('span', {}, `${data.members.length} of ${group.capacity}`)),
      el('ul', {class: 'grp-member-list'}, data.members.map(memberRow)));
    pictures(article, signal);
  }
  let signature = '', timer, latest;
  redraw = () => {if (latest && !members.querySelector('.grp-manage[open]')) {const stick = atBottom(); draw(latest); if (stick) toBottom();}};
  async function poll(force = false) {
    clearTimeout(timer);
    if (signal.aborted || !currentUser()) return;
    try {
      const data = await api('groups', `/api/groups/${id}/chat/`, {signal});
      if (signal.aborted) return;
      if (status.dataset.poll) {status.textContent = ''; delete status.dataset.poll;}
      // Do not close a member menu the owner is using; try again on the next tick.
      if ((force || signature !== data.signature) && (force || !members.querySelector('.grp-manage[open]'))) {
        const stick = force || !signature || atBottom();
        signature = data.signature; latest = data;
        draw(data);
        if (stick) toBottom(); else pill.hidden = false;
      }
    } catch (error) {
      if (!signal.aborted) {status.textContent = `${error.message} Chat will retry shortly.`; status.dataset.poll = '1';}
    }
    clearTimeout(timer);
    if (!signal.aborted) timer = setTimeout(poll, 3000);
  }
  signal.addEventListener('abort', () => clearTimeout(timer), {once: true});
  await poll();
}

// What a signed-in person outside the group can do, in Assignment 1's order.
function visitorActions(group, membership, info, signal) {
  const current = membership.groups.find(g => g.event_id === group.event_id);
  const request = membership.requests.find(r => r.group_id === group.id && ['pending', 'approved'].includes(r.status));
  const offer = request?.status === 'approved';
  const send = async (path, data) => {
    await api('groups', path, {method: 'POST', data, signal});
    if (!signal.aborted) reload();
  };
  const join = path => async () => {
    if (current && !await askSwitch(current.name, signal)) return;
    await send(path, {confirm_switch: Boolean(current)});
  };
  const open = !info?.missing && !info?.cancelled && new Date() < new Date(group.event_starts_at);
  const controls = [];
  if (!open) controls.push(note('New participation is closed.'));
  else if (isFull(group)) controls.push(note('This group is full.'));
  else if (offer) controls.push(post('Accept offer', 'btn btn-primary', join(`/api/requests/${request.id}/accept/`), {className: 'grp-join', before: [note('Your request was approved. Places are not reserved.', 'good')]}));
  else if (group.joining_mode === 'public') controls.push(post('Join group', 'btn btn-primary', join(`/api/groups/${group.id}/join/`), {className: 'grp-join'}));
  else if (request) controls.push(note('Your join request is pending.'));
  else controls.push(post('Request to join', 'btn btn-primary', () => send(`/api/groups/${group.id}/request/`, {})));
  if (request) controls.push(post(offer ? 'Cancel offer' : 'Cancel request', 'btn btn-ghost', () => send(`/api/requests/${request.id}/cancel/`, {})));
  return controls;
}
