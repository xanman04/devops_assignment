// Public Discovery pages. Markup, wording and behaviour follow Assignment 1's templates, map.js and browse.js.
import {api, base, currentUser} from './api.js';
import {el, link, external, button, icon, page, heading, backLink, sectionHeading, genreChip, mediaList, styled, safeColor, accent, date} from './dom.js';
import * as groupPages from './groups.js';

// Decorative shapes drawn behind each genre.
const genreArt = {
  'Afro Electronic': 'percussion', 'Ambient / Experimental': 'atmosphere', 'Bass / Club': 'speaker', 'Brazilian Funk': 'percussion',
  'Breaks / Breakbeat': 'breakbeat', 'Dance / Pop': 'spark', 'Drum & Bass': 'breakbeat', 'Dubstep / 140': 'speaker', Electro: 'circuit',
  'Hard Dance / Hardcore': 'shards', 'Hard Techno': 'shards', House: 'vinyl', 'Indie Dance': 'strings', 'Industrial / EBM': 'industrial',
  'Latin Electronic': 'percussion', 'Mainstage / Commercial EDM': 'spotlight', 'Nu Disco / Disco': 'disco', 'Psy-Trance': 'spiral',
  Techno: 'circuit', Trance: 'horizon', 'Trap / Future Bass': 'synth', 'UK Garage / Bassline': 'breakbeat',
};
const art = name => el('span', {class: `genre-art genre-art-${Object.hasOwn(genreArt, name) ? genreArt[name] : 'wave'}`, 'aria-hidden': 'true'},
  [1, 2, 3, 4, 5].map(() => el('i')));
const firstSentence = text => (text || '').trim().split(/(?<=[.!?])\s+/)[0];
const paragraphs = text => text.split(/\n{2,}/).map(part => el('p', {class: 'ui-prose'}, part));
const withoutYear = 'D j M, H:i';
// Discover tiles: "01 Dec 2026 21:00".
const tileDate = event => date(event.starts_at, event.venue.timezone, 'd M Y H:i');
const bpm = tag => tag.bpm_min ? `${tag.bpm_min}–${tag.bpm_max} BPM` : 'Varies';
// Genre names and colours decorate these pages; without them the page still works.
const loadGenres = signal => api('discovery', '/api/genres/', {signal}).catch(error => {
  if (signal.aborted) throw error;
  return {categories: [], tags: []};
});
const categoriesOf = (ids, genres) => genres.categories.filter(c => ids.includes(c.id));
const orderedTags = genres => [...genres.tags].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

function bundled(path) {
  return path && !path.startsWith('/') && !path.split('/').includes('..') && /^[a-zA-Z0-9_./-]+$/.test(path) ? `assets/${path}` : '';
}
function artwork(event) {
  return event.has_poster ? `${base('discovery')}/api/events/${event.id}/poster/` : bundled(event.demo_poster);
}
// Posters are backgrounds, so one that cannot load leaves the coloured tile instead of a broken image.
function withPoster(node, event) {
  const image = artwork(event);
  if (image) node.style.backgroundImage = `url("${image}")`;
  return node;
}
function tagChip(tag, genres) {
  const parent = genres.tags.find(t => t.id === tag.id);
  const category = genres.categories.find(c => c.id === parent?.category_id);
  return styled(el('span', {class: 'tag'}, tag.name), {'--genre': safeColor(category?.color, '#777b83')});
}
export function cards(events) {
  return el('div', {class: 'grp-card-grid'}, events.map(event => {
    const past = new Date(event.ends_at) < new Date();
    const status = event.cancelled ? 'Cancelled' : past ? 'Past' : '';
    return styled(el('a', {class: `grp-card${status ? ' is-muted' : ''}`, href: `#event/${event.id}`},
      withPoster(el('span', {class: 'grp-card-art'}, !artwork(event) && icon('events', 'grp-card-glyph'),
        status && el('span', {class: 'grp-badge grp-card-role'}, status)), event),
      el('span', {class: 'grp-card-body'}, el('strong', {}, event.title), el('span', {class: 'grp-card-event'}, event.venue.name),
        el('span', {class: 'grp-card-when'}, date(event.starts_at, event.venue.timezone, withoutYear)),
        event.categories.length > 0 && el('span', {class: 'browse-dj-chips grp-card-genres'}, event.categories.slice(0, 3).map(c => genreChip(c)),
          event.categories.length > 3 && el('span', {class: 'genre genre-more'}, `+${event.categories.length - 3}`)))),
    {'--event-accent': accent(event)});
  }));
}
function artistCards(artists, genres) {
  return el('div', {class: 'genre-dj-grid'}, artists.map(a => el('a', {class: 'genre-dj-card', href: `#artist/${a.id}`},
    bundled(a.photo) ? el('img', {src: bundled(a.photo), alt: '', loading: 'lazy'}) : el('span', {class: 'performer-photo-fallback', 'aria-hidden': 'true'}, icon('profile')),
    el('span', {class: 'genre-dj-info'}, el('strong', {}, a.name),
      el('span', {class: 'browse-dj-chips'}, categoriesOf(a.category_ids || [], genres).map(c => genreChip(c)))))));
}

// One horizontally scrolling row with previous/next buttons.
function row(id, title, tiles, empty, signal) {
  const track = el('div', {class: 'browse-track', role: 'group', tabindex: 0, 'aria-label': title}, tiles.length ? tiles : el('p', {class: 'browse-empty'}, empty));
  const move = direction => track.scrollBy({left: direction * track.clientWidth * .8,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  const previous = button('‹', () => move(-1), {'aria-label': `Previous ${title.toLowerCase()}`, disabled: true});
  const next = button('›', () => move(1), {'aria-label': `Next ${title.toLowerCase()}`, disabled: true});
  const atStart = () => track.scrollLeft <= 1;
  const atEnd = () => track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
  const update = () => {previous.disabled = atStart(); next.disabled = atEnd();};
  track.addEventListener('scroll', update);
  // A sideways swipe past either end must not become the browser's back gesture.
  track.addEventListener('wheel', event => {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    if ((event.deltaX < 0 && atStart()) || (event.deltaX > 0 && atEnd())) event.preventDefault();
  }, {passive: false});
  const observer = new ResizeObserver(update);
  observer.observe(track);
  signal.addEventListener('abort', () => observer.disconnect(), {once: true});
  return el('section', {class: `browse-row browse-row--${id}`, 'aria-labelledby': `heading-${id}`},
    el('div', {class: 'browse-row-head'}, el('div', {}, el('h2', {id: `heading-${id}`}, title)),
      (tiles.length > 0 || id === 'playing') && el('div', {class: 'browse-arrows'}, previous, next)), track);
}
const eventTile = event => styled(el('a', {class: 'browse-tile event-tile', href: `#event/${event.id}`},
  artwork(event) ? withPoster(el('span', {class: 'event-tile-art', 'aria-hidden': 'true'}), event)
    : el('span', {class: 'event-tile-art event-tile-art-fallback', 'aria-hidden': 'true'}, icon('events')),
  el('span', {class: 'event-tile-copy'}, el('strong', {}, event.title), el('small', {}, el('span', {class: 'event-tile-line'}, event.venue.name), ' ', el('span', {class: 'event-tile-line'}, tileDate(event))))),
{'--tile-color': accent(event, '#9ca0a9')});
const genreTile = category => styled(el('a', {class: 'browse-tile genre-tile', href: `#genre/${category.slug}`},
  art(category.name), el('strong', {title: category.name}, category.name), el('small', {}, firstSentence(category.description))), {'--tile-color': safeColor(category.color)});
const photo = person => el('span', {class: 'browse-art dj-browse-photo'}, el('img', {src: bundled(person.photo), alt: '', loading: 'lazy'}));
const tileColor = categories => categories.length ? {'--tile-color': safeColor(categories[0].color)} : {};
function artistTile(person, genres) {
  const categories = categoriesOf(person.category_ids, genres);
  return styled(el('a', {class: 'browse-tile performer-tile artist-tile', href: `#artist/${person.id}`},
    bundled(person.photo) ? photo(person) : el('span', {class: 'browse-art performer-placeholder', 'aria-hidden': 'true'}, el('span', {}, person.name.slice(0, 2).toUpperCase())),
    el('strong', {title: person.name}, person.name),
    categories.length ? el('span', {class: 'browse-dj-chips'}, genreChip(categories[0]),
      categories.length > 1 && el('span', {class: 'genre genre-more', title: 'Open profile to see all genres'}, `+${categories.length - 1}`)) : el('small')),
  tileColor(categories));
}
// Artists known only from a listening example link to that example.
function creditTile(credit) {
  const name = credit.artist_credit.trim(), tile = external([], credit.url);
  tile.className = 'browse-tile performer-tile artist-tile';
  tile.append(el('span', {class: 'browse-art performer-placeholder', 'aria-hidden': 'true'}, el('span', {}, name.slice(0, 2).toUpperCase())),
    el('strong', {title: name}, name), el('small', {}, credit.title));
  return tile;
}
function nearbyTile(person, event, genres) {
  const categories = categoriesOf(person.category_ids || [], genres);
  return styled(el('a', {class: 'browse-tile nearby-tile', href: `#artist/${person.id}`},
    bundled(person.photo) ? photo(person) : el('span', {class: 'browse-art'}, icon('profile')),
    el('strong', {}, person.name), el('small', {}, `${event.title} · ${event.venue.name}`),
    categories.length > 0 && el('span', {class: 'browse-dj-chips'}, categories.map(c => genreChip(c)))), tileColor(categories));
}
// Great-circle distance in kilometres.
function distance(latitude, longitude, venue) {
  const radians = degrees => degrees * Math.PI / 180;
  const a = Math.sin(radians(venue.latitude - latitude) / 2) ** 2
    + Math.cos(radians(latitude)) * Math.cos(radians(venue.latitude)) * Math.sin(radians(venue.longitude - longitude) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}
// People commonly type "and" for the ampersand used in curated genre names.
function searchVariants(query) {
  const variants = new Set([query, query.replace(/\band\b/gi, '&'), query.replaceAll('&', 'and'), query.replace(/[\s-]+/g, '')].filter(Boolean));
  if (['dnb', 'drumnbass'].includes(query.toLowerCase().replace(/[^a-z0-9]+/g, ''))) variants.add('drum & bass');
  return [...variants];
}

export async function discover(root, search, signal) {
  const query = (search || '').trim().slice(0, 80);
  document.title = 'Discover · Bassline';
  const body = page(heading('Discover', 'Find what moves you.'));
  root.append(body);
  const terms = query ? searchVariants(query) : [];
  // Credited artists only add to the last row, so the page does not depend on them.
  const credits = api('discovery', `/api/artists/credits/?${new URLSearchParams(terms.map(term => ['q', term]))}`, {signal}).catch(() => ({credits: []}));
  const [all, genres, artists, credited, ...found] = await Promise.all([api('discovery', '/api/browse/', {signal}),
    api('discovery', '/api/genres/', {signal}), api('discovery', '/api/artists/', {signal}), credits,
    ...terms.map(term => api('discovery', `/api/browse/?q=${encodeURIComponent(term)}`, {signal}))]);
  if (signal.aborted) return;
  const has = (...values) => terms.some(term => values.some(value => (value || '').toLowerCase().includes(term.toLowerCase())));
  let {events} = all, {categories} = genres, people = artists.artists, tags = [];
  if (query) {
    // The service searches everything but the address; the rest of the catalogue is matched here.
    const matched = [...found.flatMap(result => result.events), ...all.events.filter(event => has(event.venue.address))];
    events = [...new Map(matched.map(event => [event.id, event])).values()].sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.id - b.id);
    tags = orderedTags(genres).filter(t => has(t.name, t.description));
    categories = categories.filter(c => has(c.name, c.description) || tags.some(t => t.category_id === c.id));
    people = people.filter(a => has(a.name, a.description, ...categoriesOf(a.category_ids, genres).map(c => c.name)));
  }
  const searchHeading = query && el('p', {class: 'search-heading'}, `Results for “${query}”`);
  const noResults = query && el('div', {class: 'discover-no-results', hidden: true}, el('h2', {}, `No results for “${query}”`),
    el('p', {}, 'Try an event, venue, artist, genre, or subgenre name.'));
  if (query) body.append(searchHeading, noResults);
  const add = (id, title, tiles, empty) => {if (tiles.length || !query) body.append(row(id, title, tiles, empty, signal));};
  add('events', 'Upcoming events', events.slice(0, 24).map(eventTile), 'No public events yet.');
  const playing = row('playing', 'Playing near me', [], 'Checking your location for upcoming performers.', signal);
  body.append(playing);
  add('genres', 'Genres', categories.slice(0, 24).map(genreTile), 'No curated genres yet.');
  if (query) add('subgenres', 'Subgenres', tags.slice(0, 24).flatMap(t => {
    const parent = genres.categories.find(c => c.id === t.category_id);
    return parent ? styled(el('a', {class: 'browse-tile subgenre-tile', href: `#genre/${parent.slug}/${t.slug}`},
      el('span', {class: 'subgenre-tile-art', 'aria-hidden': 'true'}), el('strong', {title: t.name}, t.name), el('small', {}, parent.name)),
    {'--tile-color': safeColor(parent.color)}) : [];
  }));
  people = people.slice(0, 24);
  const profiled = new Set(people.map(a => a.name.toLowerCase()));
  add('performers', 'Artists & DJs', [...people.map(a => artistTile(a, genres)),
    ...credited.credits.filter(c => !profiled.has(c.artist_credit.trim().toLowerCase())).map(creditTile)], 'No artist or DJ profiles yet.');

  // Performers within 30 km, each with their next event, soonest first.
  const track = playing.querySelector('.browse-track');
  const show = (...content) => {track.replaceChildren(...content); track.dispatchEvent(new Event('scroll'));};
  function explain(text, retry) {
    if (signal.aborted) return;
    if (!query) {
      show(el('p', {class: 'browse-empty'}, text));
      if (retry) track.append(button('Use my location', retry, {class: 'button'}));
      return;
    }
    playing.remove();
    if (!body.querySelector('.browse-row')) {noResults.hidden = false; searchHeading.remove();}
  }
  const enable = 'Enable location access to see performers playing near you.';
  if (!navigator.geolocation) {explain(enable); return;}
  const locate = blocked => navigator.geolocation.getCurrentPosition(({coords}) => {
    if (signal.aborted) return;
    const nearby = all.events.filter(event => distance(coords.latitude, coords.longitude, event.venue) <= 30 && (!query || has(event.title, event.venue.name,
      event.venue.address, ...[...event.categories, ...event.tags, ...event.performers].map(item => item.name))));
    const seen = new Map();
    for (const event of nearby) for (const person of event.performers) if (!seen.has(person.id)) seen.set(person.id, [person, event]);
    if (!seen.size) {explain('No linked artists or DJs are playing within 30 km in the next two weeks.'); return;}
    show(...[...seen.values()].map(([person, event]) => nearbyTile(artists.artists.find(a => a.id === person.id) || person, event, genres)));
  }, error => explain(blocked && error.code === 1 ? blocked : enable, () => {
    explain('Checking your location for upcoming performers.');
    track.focus({preventScroll: true}); // The button is gone.
    locate('Location is blocked. Allow it for this site in your browser, then try again.');
  }), {enableHighAccuracy: false, maximumAge: 300000, timeout: 8000});
  locate();
}

// Two songs and a set when both exist; otherwise fill the slots with what there is.
function highlights(recordings) {
  const tracks = recordings.filter(r => r.kind === 'track'), sets = recordings.filter(r => r.kind === 'set');
  const chosen = tracks.length && sets.length ? [...tracks.slice(0, 2), ...sets.slice(0, 1)] : tracks.length ? tracks : sets;
  return [...new Set([...chosen, ...tracks.slice(2), ...sets.slice(1)])].slice(0, 3)
    .map(r => ({...r, artist_credit: r.kind === 'set' ? 'Set' : 'Track'}));
}
const kinds = {track: 'Track', set: 'Set', artist_page: 'Artist page'};
// The Groups service answers separately, so this section never holds up or breaks the event page.
async function attendance(section, event, signal) {
  const open = !event.cancelled && new Date() < new Date(event.starts_at);
  const body = el('div');
  section.append(el('div', {class: 'event-group-heading'}, sectionHeading('GO TOGETHER', 'Attending alone?'),
    open && currentUser() && link('Create a group +', `#create-group/${event.id}`, {class: 'event-group-create'})),
  !open && el('p', {class: 'muted'}, 'New group participation is closed.') || '', body);
  try {
    const {groups} = await api('groups', `/api/events/${event.id}/groups/`, {signal});
    if (signal.aborted) return;
    body.append(groups.length ? groupPages.groupRows(groups) : el('p', {class: 'go-empty'}, 'No groups yet. You can be the first to start one.'));
  } catch {
    if (!signal.aborted) body.append(el('p', {class: 'go-empty'}, 'Groups could not be loaded. ', link('Try the groups page', `#event-groups/${event.id}`)));
  }
}
export async function eventDetail(root, id, signal) {
  const [event, genres] = await Promise.all([api('discovery', `/api/events/${id}/content/`, {signal}), loadGenres(signal)]);
  // Photos and songs for the lineup. A profile that cannot load still gets its name and link.
  const lineup = await Promise.all(event.performers.map(a => api('discovery', `/api/artists/${a.id}/`, {signal}).catch(() => ({...a, recordings: []}))));
  if (signal.aborted) return;
  document.title = `${event.title} · Bassline`;
  const zone = event.venue.timezone;
  const heard = lineup.map(person => [person, highlights(person.recordings)]).filter(([, chosen]) => chosen.length);
  const together = el('section', {class: 'event-lower-section'});
  root.append(styled(el('article', {class: 'event-detail'}, backLink('#discover'),
    el('div', {class: 'event-hero'},
      artwork(event) ? withPoster(el('div', {class: 'event-hero-poster', role: 'img', 'aria-label': 'Event poster'}), event)
        : el('div', {class: 'event-hero-poster event-poster-fallback', 'aria-hidden': 'true'}, el('span', {}, 'BASSLINE'), el('i'), el('i'), el('i')),
      el('div', {class: 'event-hero-copy'}, el('p', {class: 'event-kicker'}, `EVENT · ${event.venue.name}`), el('h1', {}, event.title),
        event.cancelled && el('p', {class: 'notice'}, 'Cancelled. Retained for updates and group coordination.'),
        el('div', {class: 'event-facts'},
          el('div', {}, el('span', {class: 'event-fact-label'}, 'WHEN'), el('time', {datetime: event.starts_at}, date(event.starts_at, zone)),
            el('span', {}, `Until ${date(event.ends_at, zone, withoutYear)} · ${zone}`)),
          el('div', {}, el('span', {class: 'event-fact-label'}, 'WHERE'), el('strong', {}, event.venue.name), el('span', {}, event.venue.address))),
        el('div', {class: 'event-actions'}, event.ticket_url && Object.assign(external('Tickets ↗', event.ticket_url), {className: 'event-action-link'})))),
    lineup.length > 0 && el('section', {class: 'event-lower-section'}, sectionHeading('ON THE LINEUP', 'Artists & DJs'), artistCards(lineup, genres)),
    el('div', {class: 'event-detail-grid'},
      el('section', {class: 'event-section event-music'}, el('p', {class: 'event-section-kicker'}, 'THE SOUND'), el('h2', {}, 'Music & tempo'),
        el('div', {class: 'tags'}, event.categories.map(c => genreChip(c, `#genre/${c.slug}`)), event.tags.map(t => tagChip(t, genres))),
        el('div', {class: 'event-tempo'}, el('span', {}, 'ESTIMATED RANGE'), el('strong', {}, event.tempo))),
      el('section', {class: 'event-section event-about'}, el('p', {class: 'event-section-kicker'}, 'ABOUT THE NIGHT'), el('h2', {}, 'What to expect'),
        el('div', {class: 'event-description'}, paragraphs(event.description)))),
    el('div', {id: 'event-participation'}),
    el('section', {class: 'event-lower-section'}, sectionHeading('EXPLORE THE SOUND', 'What does this music sound like?'),
      el('div', {class: `event-sound-grid${heard.length ? ' has-lineup' : ''}`},
        event.samples.length > 0 && el('div', {class: 'event-sound-col'}, el('h3', {class: 'event-sound-sub'}, 'The genre'), mediaList(event.samples)),
        heard.length > 0 && el('div', {class: 'event-sound-col'}, el('h3', {class: 'event-sound-sub'}, 'From the lineup'), heard.map(([person, chosen]) => el('div', {class: 'event-sound-artist'},
          link(person.name, `#artist/${person.id}`, {class: 'event-sound-artist-name'}), mediaList(chosen))))),
      !event.samples.length && !heard.length && !event.references.length && el('p', {class: 'muted'}, 'No listening examples yet. Explore the genre links above.'),
      event.references.length > 0 && el('div', {class: 'event-organiser-links'}, el('h3', {class: 'event-sound-sub'}, 'Added by the organiser'),
        el('div', {class: 'cards'}, event.references.map(r => el('div', {class: 'card'}, external([r.title, el('span', {'aria-hidden': 'true'}, ' ↗')], r.url),
          el('p', {}, `${r.artist_credit} · ${kinds[r.kind] || r.kind}`))))),
      // Shown by the account controls to people who may edit this event.
      el('p', {id: 'event-add-reference', hidden: true}, link('Add a listening reference', `#event-references/${event.id}`))),
    together), {'--event-accent': accent(event)}));
  attendance(together, event, signal);
}

export async function genre(root, id, signal, subgenre) {
  const [data, genres] = await Promise.all([
    api('discovery', /^\d+$/.test(id) ? `/api/genres/${id}/` : `/api/genres/slug/${id}/`, {signal}), loadGenres(signal)]);
  if (signal.aborted) return;
  document.title = `${data.name} · Bassline`;
  // A song shared with another genre counts only for this genre's subgenres.
  const own = new Set(data.tags.map(t => t.id));
  const general = data.samples.filter(s => !s.tag_ids.some(tag => own.has(tag)));
  const subgenres = [...data.tags].sort((a, b) => a.name.localeCompare(b.name)).map(t => {
    const songs = data.samples.filter(s => s.tag_ids.includes(t.id));
    return el('details', {class: 'subgenre-card', open: t.slug === subgenre}, el('summary', {},
      el('span', {class: 'subgenre-card-heading'}, el('strong', {}, t.name), el('span', {}, bpm(t))),
      el('span', {class: 'subgenre-preview'}, firstSentence(t.description)),
      el('span', {class: 'subgenre-more'}, `Read more${songs.length ? ` · ♪ ${songs.length}` : ''} `, el('span', {'aria-hidden': 'true'}, '⌄'))),
    el('div', {class: 'subgenre-full'}, paragraphs(t.description),
      songs.length > 0 && el('div', {class: 'subgenre-songs'}, el('p', {class: 'subgenre-songs-label'}, 'HEAR IT'), mediaList(songs, false))));
  });
  root.append(styled(el('article', {class: 'genre-detail event-detail'}, backLink('#discover'),
    el('header', {class: 'genre-detail-hero'}, el('div', {class: 'genre-detail-art', 'aria-hidden': 'true'}, art(data.name)),
      el('div', {class: 'genre-detail-intro'}, el('p', {class: 'event-kicker'}, 'EXPLORE THE SOUND'), el('h1', {}, data.name), el('p', {}, data.description),
        el('div', {class: 'genre-detail-facts'},
          el('div', {}, el('span', {class: 'event-fact-label'}, 'REFERENCE TEMPO'), el('strong', {}, data.tempo)),
          el('div', {}, el('span', {class: 'event-fact-label'}, 'EXPLORE'), el('strong', {}, `${data.tags.length} subgenres`)))),
      general.length > 0 && el('div', {class: 'genre-start'}, el('p', {class: 'genre-start-label'}, 'HEAR THE GENRE'), mediaList(general))),
    el('section', {class: 'event-lower-section'}, sectionHeading('FIND YOUR CORNER', 'Subgenres', `A quick guide to the sounds within ${data.name}.`),
      el('div', {class: 'subgenre-grid'}, subgenres.length ? subgenres : el('p', {class: 'muted'}, 'No subgenres yet.'))),
    el('section', {class: 'event-lower-section'}, sectionHeading('PEOPLE BEHIND THE SOUND', 'Artists & DJs to explore'),
      data.artists.length ? artistCards(data.artists, genres) : el('p', {class: 'muted'}, 'No curated artists or DJs for this genre yet.'))),
  {'--event-accent': safeColor(data.color)}));
  // One subgenre is open at a time; clicking elsewhere or pressing Escape closes it.
  document.addEventListener('click', event => {
    const inside = event.target instanceof Element ? event.target.closest('.subgenre-card') : null;
    for (const card of subgenres) if (card !== inside) card.open = false;
  }, {capture: true, signal});
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') for (const card of subgenres) card.open = false;
  }, {signal});
  root.querySelector('details[open]')?.scrollIntoView({block: 'start'});
}

const socialNames = {instagram: 'Instagram', youtube: 'YouTube', soundcloud: 'SoundCloud', spotify: 'Spotify', 'apple-music': 'Apple Music'};
export async function artist(root, id, signal) {
  const [data, genres] = await Promise.all([api('discovery', `/api/artists/${id}/`, {signal}), loadGenres(signal)]);
  if (signal.aborted) return;
  document.title = `${data.name} · Bassline`;
  const categories = categoriesOf(data.category_ids, genres);
  const tracks = data.recordings.filter(r => r.kind === 'track'), sets = data.recordings.filter(r => r.kind === 'set');
  const facts = [['FROM', data.origin], ['ACTIVE SINCE', data.active_since], ['LABELS', data.labels]].filter(([, value]) => value);
  const social = data.links.map(l => {
    const name = socialNames[l.platform] || l.platform;
    const node = external(icon(l.platform), l.url);
    node.setAttribute('aria-label', `${data.name} on ${name}`); node.setAttribute('title', name);
    return el('li', {}, node);
  });
  root.append(styled(el('article', {class: 'dj-detail event-detail'}, backLink('#discover'),
    el('header', {class: 'dj-hero'}, el('div', {class: 'dj-hero-image'},
      bundled(data.photo) ? el('img', {class: 'dj-detail-photo', src: bundled(data.photo), alt: data.name})
        : el('div', {class: 'dj-detail-photo performer-hero-fallback', 'aria-hidden': 'true'}, icon('profile')),
      data.photo_credit && el('p', {class: 'dj-photo-credit'}, 'Photo: ', external(data.photo_credit, data.photo_source_url), ` · ${data.photo_license} · resized WebP`)),
    el('div', {class: 'dj-hero-copy'}, el('p', {class: 'event-kicker'}, 'ARTIST / DJ PROFILE'), el('h1', {}, data.name), el('p', {class: 'dj-lead'}, data.description),
      el('div', {class: 'dj-hero-genres', role: 'group', 'aria-label': 'Genres'}, categories.map(c => genreChip(c, `#genre/${c.slug}`))),
      facts.length > 0 && el('dl', {class: 'dj-facts'}, facts.map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value)))),
      (data.official_url || social.length > 0) && el('div', {class: 'dj-links'},
        data.official_url && Object.assign(external('Official site ↗', data.official_url), {className: 'dj-official-link'}),
        social.length > 0 && el('ul', {class: 'dj-social', 'aria-label': 'Social and streaming profiles'}, social)))),
    el('div', {class: `dj-explore-grid${tracks.length && sets.length ? ' has-sets' : ''}`},
      (tracks.length > 0 || !sets.length) && el('section', {class: 'event-lower-section dj-listen-section'},
        tracks.length ? sectionHeading('FROM THE STUDIO', 'Top songs') : sectionHeading('LISTEN IN', 'Explore their sound'),
        tracks.length ? mediaList(tracks) : el('div', {class: 'dj-genre-grid'}, categories.map(c => styled(el('a', {class: 'dj-genre-card', href: `#genre/${c.slug}`},
          el('strong', {}, c.name), el('span', {}, firstSentence(c.description)), el('span', {class: 'dj-media-action'}, 'Explore the genre ↗')), {'--genre': safeColor(c.color)})))),
      sets.length > 0 && el('section', {class: 'event-lower-section dj-sets-section'}, sectionHeading('FROM THE BOOTH', 'Past sets & mixes'), mediaList(sets))),
    data.events.length > 0 && el('section', {class: 'event-lower-section'}, sectionHeading('COMING UP', 'Upcoming events'),
      el('div', {class: 'dj-upcoming-list'}, data.events.slice(0, 12).map(event => el('a', {class: 'dj-upcoming-item', href: `#event/${event.id}`},
        el('time', {datetime: event.starts_at}, date(event.starts_at, event.venue.timezone, 'j M')),
        el('span', {}, el('strong', {}, event.title), el('small', {}, event.venue.name)), el('span', {'aria-hidden': 'true'}, '↗')))))),
  {'--event-accent': safeColor(categories[0]?.color, '#9da5b4')}));
}

// Assignment 1's softened basemap colours.
const mapPalette = {
  background: {'background-color': '#252b32'}, water: {'fill-color': '#20323b'}, waterway: {'line-color': '#30444e'},
  landuse_residential: {'fill-color': '#2b3037'}, landuse_park: {'fill-color': '#2d3c35'}, landcover_wood: {'fill-color': '#2b3932'},
  building: {'fill-color': '#333941', 'fill-outline-color': '#444c55'}, highway_path: {'line-color': '#48515a'}, highway_minor: {'line-color': '#505a64'},
  highway_major_casing: {'line-color': '#39414a'}, highway_major_inner: {'line-color': '#65707b'}, highway_major_subtle: {'line-color': '#48525c'},
  highway_motorway_casing: {'line-color': '#3e4852'}, highway_motorway_inner: {'line-color': '#737e89'},
  railway: {'line-color': '#4a545e'}, railway_minor: {'line-color': '#424c56'},
  highway_name_other: {'text-color': '#a9b1ba', 'text-halo-color': '#252b32'}, highway_name_motorway: {'text-color': '#b5bdc5'},
};
function softenMap(map) {
  for (const [id, paint] of Object.entries(mapPalette)) {
    if (map.getLayer(id)) for (const [property, color] of Object.entries(paint)) map.setPaintProperty(id, property, color);
  }
  if (map.getLayer('landcover_wood')) map.setPaintProperty('landcover_wood', 'fill-pattern', null);
  if (map.getLayer('highway_minor')) map.setLayerZoomRange('highway_minor', 12, 24);
  if (map.getLayer('highway_path')) map.setLayerZoomRange('highway_path', 13, 24);
  for (const layer of map.getStyle().layers) {
    if (!layer.id.startsWith('place_') || layer.type !== 'symbol') continue;
    map.setPaintProperty(layer.id, 'text-color', '#c1c8cf');
    map.setPaintProperty(layer.id, 'text-halo-color', '#252b32');
  }
}
// A light outline for dark genre colours, and readable text on a selected chip.
function filterChip(item, color, checked) {
  const channels = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16));
  const brightness = channels[0] * .299 + channels[1] * .587 + channels[2] * .114;
  const lift = brightness < 70 ? .38 : brightness < 120 ? .2 : 0;
  const input = el('input', {type: 'checkbox', value: item.id, checked});
  const chip = styled(el('label', {class: 'filter-chip'}, input, item.name), {'--genre': color,
    '--chip-outline': `rgb(${channels.map(channel => Math.round(channel + (255 - channel) * lift)).join(',')})`,
    '--chip-selected-ink': brightness < 130 ? '#edf0f5' : '#262932'});
  return {chip, input, item};
}
const menu = (iconName, summary, sign, content) => el('details', {class: 'filter-menu'},
  el('summary', {}, icon(iconName), summary, el('span', {'aria-hidden': 'true'}, sign)), content);

// Filters and position last while the page is open, as when the map stayed mounted between pages. Only the
// camera is stored, for this tab; nothing personal or secret is.
const cameraKey = 'bassline-map-camera-v2';
function savedCamera() {
  let camera;
  try {camera = JSON.parse(sessionStorage.getItem(cameraKey));} catch {return null;}
  const valid = Array.isArray(camera?.center) && camera.center.length === 2 && camera.center.every(Number.isFinite)
    && Math.abs(camera.center[0]) <= 180 && Math.abs(camera.center[1]) <= 90 && camera.zoom >= 1 && camera.zoom <= 20;
  return valid ? camera : null;
}
const kept = {start: null, end: null, categories: new Set(), tags: new Set(), location: null};
const mapTime = event => new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short', timeZone: event.timezone}).format(new Date(event.starts_at));
const localDay = offset => {
  const value = new Date(); value.setDate(value.getDate() + offset);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
};
const gradient = (categories, angle, fallback) => {
  const colors = categories.map(c => c.color).filter(color => safeColor(color, '') === color);
  return colors.length > 1 ? `linear-gradient(${angle}deg,${colors.join(',')})` : colors[0] || fallback;
};

export async function near(root, filters, signal) {
  root.classList.add('home-layout');
  const status = el('p', {class: 'live-map-status', role: 'status'}, '0 events at 0 venues.');
  const canvas = el('div', {id: 'map', role: 'region', 'aria-label': 'Event map'});
  const items = el('div', {}, el('p', {}, 'Loading nearby events…'));
  const locateButton = button('', () => locate(true), {title: 'Near my location', 'aria-label': 'Near my location'});
  locateButton.append(icon('location'));
  const listToggle = button('List', () => {
    list.hidden = !list.hidden;
    listToggle.setAttribute('aria-expanded', String(!list.hidden));
    if (!list.hidden) closePanel();
  }, {'aria-expanded': 'false', 'aria-controls': 'map-results'});
  const list = el('section', {id: 'map-results', class: 'live-map-results', 'aria-label': 'Map results', hidden: true},
    button('×', () => hideList(), {id: 'list-close', 'aria-label': 'Close event list'}), el('h2', {}, 'Events in this area'), items);
  const panelTitle = el('h2'), panelItems = el('div');
  const panel = el('section', {id: 'event-panel', class: 'live-event-panel', 'aria-label': 'Events at selected venue', hidden: true},
    button('×', () => closePanel(), {id: 'panel-close', 'aria-label': 'Close event preview'}), el('p', {class: 'live-label'}, 'EVENTS AT THIS VENUE'), panelTitle, panelItems);
  const mapPage = el('section', {class: 'live-map-page', 'aria-label': 'Near me'}, el('h1', {class: 'sr-only'}, 'Near me'), canvas,
    el('div', {class: 'live-map-tools'}, locateButton, listToggle), status, panel, list);
  root.append(mapPage);

  const camera = savedCamera();
  let map, failure = '', dot, timer, request, selected = null, filterKey = null, filtersReady = false, pins = new Map(), venues = [];
  let categoryChips = [], tagChips = [];
  function hideList() {list.hidden = true; listToggle.setAttribute('aria-expanded', 'false');}
  function closePanel() {panel.hidden = true; selected = null;}
  // A map that cannot load, before or after the events arrive, leaves the list in its place.
  function fail(text) {
    if (signal.aborted) return;
    failure = text; status.textContent = text;
    mapPage.classList.add('ui-map-failed');
    closePanel(); list.hidden = false; listToggle.setAttribute('aria-expanded', 'true');
  }
  canvas.addEventListener('click', () => hideList());
  document.addEventListener('keydown', event => {if (event.key === 'Escape') hideList();}, {signal});

  function eventTags(event, linked) {
    const colors = new Map(event.categories.map(c => [c.id, c.color]));
    return el('div', {class: 'tags'}, event.categories.map(c => genreChip(c, linked ? `#genre/${c.id}` : '')),
      event.tags.map(t => styled(el('span', {class: 'tag'}, t.name), colors.has(t.category_id) ? {'--genre': safeColor(colors.get(t.category_id))} : {})));
  }
  function showVenue(venue) {
    selected = venue.venue_id;
    hideList();
    panelTitle.textContent = venue.name;
    panelItems.replaceChildren(...venue.events.map(event => el('article', {}, link(event.title, `#event/${event.id}`), el('p', {}, mapTime(event)), eventTags(event, true))));
    panel.style.borderTopColor = safeColor(venue.categories[0]?.color, '#9da5b4');
    panel.hidden = false;
  }
  // Pins stay mounted beyond the screen; the list and the count cover only what is in view.
  function render() {
    if (signal.aborted || !filtersReady) return;
    const bounds = map?.getBounds();
    const west = bounds?.getWest(), span = bounds ? bounds.getEast() - west : 360;
    const visible = venues.filter(venue => !bounds || (venue.latitude >= bounds.getSouth() && venue.latitude <= bounds.getNorth()
      && (span >= 360 || ((venue.longitude - west) % 360 + 360) % 360 <= span)));
    const shown = visible.flatMap(venue => venue.events);
    items.replaceChildren(...visible.flatMap(venue => venue.events.map(event => styled(el('article', {class: 'card'}, link(event.title, `#event/${event.id}`),
      el('p', {}, `${venue.name} · ${mapTime(event)}`), eventTags(event, false)), {'--event-color': gradient(event.categories, 180, '')}))),
    ...(shown.length ? [] : [el('p', {}, 'No events match this area and date range. Move the map or adjust the filters.')]));
    status.textContent = failure || `${shown.length} event${shown.length === 1 ? '' : 's'} at ${visible.length} venue${visible.length === 1 ? '' : 's'}.`;
  }
  function placePins(changed) {
    if (!map) return;
    const fetched = new Set(venues.map(venue => venue.venue_id));
    for (const venue of venues) {
      let entry = pins.get(venue.venue_id);
      if (!entry) {
        const pin = button('', () => showVenue(entry.venue), {class: 'event-pin'});
        pin.append(el('span'));
        entry = {pin, venue, marker: new window.maplibregl.Marker({element: pin, anchor: 'bottom'}).setLngLat([venue.longitude, venue.latitude]).addTo(map)};
        pins.set(venue.venue_id, entry);
      }
      entry.venue = venue;
      entry.marker.setLngLat([venue.longitude, venue.latitude]);
      styled(entry.pin, {'--pin-color': gradient(venue.categories, 135, '#a9aab0')});
      entry.pin.setAttribute('aria-label', `${venue.name}: ${venue.count} event${venue.count === 1 ? '' : 's'}`);
      entry.pin.firstElementChild.textContent = venue.count > 1 ? String(venue.count) : '•';
    }
    // Panning back keeps earlier pins; a changed filter replaces them.
    if (changed) for (const [id, entry] of pins) if (!fetched.has(id)) {entry.marker.remove(); pins.delete(id);}
    const still = venues.find(venue => venue.venue_id === selected);
    if (still) showVenue(still); else closePanel();
  }
  async function refresh() {
    request?.abort(); const active = new AbortController(); request = active;
    const query = new URLSearchParams();
    if (kept.start) query.set('start', new Date(`${kept.start}T00:00:00`).toISOString());
    if (kept.end) query.set('end', new Date(`${kept.end}T00:00:00`).toISOString());
    const refined = new Set(tagChips.filter(t => kept.tags.has(t.item.id)).map(t => t.item.category_id));
    const broad = [...kept.categories].filter(id => !refined.has(id));
    if (broad.length) query.set('categories', broad.join(','));
    if (kept.tags.size) query.set('tags', [...kept.tags].join(','));
    query.set('match', 'any');
    const key = query.toString();
    if (map) {
      // At street-level zoom, still load roughly the neighbouring districts.
      const bounds = map.getBounds(), wrap = value => ((value + 180) % 360 + 360) % 360 - 180;
      const south = bounds.getSouth(), north = bounds.getNorth(), west = bounds.getWest(), east = bounds.getEast();
      const latitudePad = Math.max((north - south) * .75, .12), longitudePad = Math.max((east - west) * .75, .18);
      const wide = east - west + 2 * longitudePad >= 360;
      query.set('bounds', [Math.max(-90, south - latitudePad), wide ? -180 : wrap(west - longitudePad),
        Math.min(90, north + latitudePad), wide ? 180 : wrap(east + longitudePad)].join(','));
    }
    const stop = () => active.abort();
    signal.addEventListener('abort', stop, {once: true});
    try {
      const data = await api('discovery', `/api/map/events/?${query}`, {signal: active.signal});
      if (active.signal.aborted) return;
      venues = data.venues;
      placePins(key !== filterKey); filterKey = key; render();
    } catch (error) {if (!active.signal.aborted && !failure) status.textContent = error.message;}
    finally {signal.removeEventListener('abort', stop);}
  }
  const schedule = () => {clearTimeout(timer); timer = setTimeout(() => {if (filtersReady && !signal.aborted) refresh();}, 300);};
  function placeDot() {
    dot?.remove();
    dot = new window.maplibregl.Marker({element: el('span', {class: 'location-dot'})}).setLngLat([kept.location.longitude, kept.location.latitude]).addTo(map);
  }
  function locate(recenter) {
    const go = () => {const {latitude, longitude, zoom} = kept.location; map.flyTo({center: [longitude, latitude], zoom, duration: 1400, curve: 1.2, essential: true});};
    if (!map) return;
    if (kept.location) {placeDot(); if (recenter) go(); return;}
    navigator.geolocation?.getCurrentPosition(({coords}) => {
      if (signal.aborted || !map) return;
      const radius = Number.isFinite(coords.accuracy) ? Math.max(coords.accuracy, 1) : 1000;
      kept.location = {latitude: coords.latitude, longitude: coords.longitude, zoom: radius <= 75 ? 17 : radius <= 250 ? 16 : radius <= 750 ? 15 : radius <= 2000 ? 13 : 11};
      placeDot();
      if (recenter || !camera) go();
    }, () => {}, {enableHighAccuracy: true, timeout: 15000, maximumAge: 0});
  }
  // The map starts at once and fills with pins when the events arrive.
  async function startMap() {
    try {
      // Same pinned renderer as the original Bassline interface; network failure leaves the list usable.
      const module = await import('https://unpkg.com/maplibre-gl@6.3.0/dist/maplibre-gl.mjs');
      if (signal.aborted) return;
      window.maplibregl = module;
      map = new module.Map({container: canvas, style: 'https://tiles.openfreemap.org/styles/dark', center: camera?.center || [-3.72, 40.40], zoom: camera?.zoom ?? 10.5,
        minZoom: 1, maxTileCacheZoomLevels: 8, cancelPendingTileRequestsWhileZooming: false});
      map.on('style.load', () => softenMap(map));
      map.on('moveend', () => {
        const center = map.getCenter();
        try {sessionStorage.setItem(cameraKey, JSON.stringify({center: [center.lng, center.lat], zoom: map.getZoom()}));} catch {/* Storage is blocked. */}
        schedule();
      });
      map.on('error', () => {if (!map.isStyleLoaded()) fail('Map tiles unavailable. The event list is still usable.');});
      placePins(true); render(); schedule(); locate(false);
    } catch {
      map = undefined;
      fail('The map could not load. Browse upcoming events in the list.');
    }
  }
  const stopMap = () => {clearTimeout(timer); request?.abort(); map?.remove(); map = undefined;};
  signal.addEventListener('abort', stopMap, {once: true});
  startMap();

  let genres;
  try {
    genres = await api('discovery', '/api/genres/', {signal});
  } catch (error) {stopMap(); throw error;} // The router shows its error page in place of the map.
  if (signal.aborted) return;

  // Sidebar filters.
  kept.start ??= localDay(0); kept.end ??= localDay(14);
  const dateSummary = el('span'), dateHint = el('span', {class: 'date-range-hint'});
  const start = el('input', {type: 'date', name: 'start', value: kept.start}), end = el('input', {type: 'date', name: 'end', value: kept.end});
  const presets = [['Tonight', 0], ['Next 3 days', 3], ['Next two weeks', 14], ['Next 30 days', 30]].map(([label, days]) => ({days: days || 1,
    node: button(label, () => {
      start.value = localDay(0); end.value = localDay(days || 1);
      showDates(); dateMenu.open = false; schedule();
    })}));
  function showDates() {
    kept.start = start.value; kept.end = end.value;
    for (const preset of presets) preset.node.setAttribute('aria-pressed', String(start.value === localDay(0) && end.value === localDay(preset.days)));
    const range = start.value && end.value ? `${start.value} – ${end.value}` : '';
    dateHint.textContent = range;
    dateSummary.textContent = start.value === localDay(0) && end.value === localDay(14) ? 'Next two weeks' : range || 'Choose dates';
  }
  const dateMenu = menu('events', dateSummary, '⌄', el('div', {class: 'filter-menu-content date-filter-content'},
    el('div', {class: 'filter-head'}, el('strong', {}, 'When'), dateHint), el('div', {class: 'date-presets'}, presets.map(p => p.node)),
    el('div', {class: 'filter-head subgenre-head'}, el('strong', {}, 'Custom range')),
    el('div', {class: 'date-fields'}, el('label', {}, 'From ', start), el('label', {}, 'Until ', end))));
  const colors = new Map(genres.categories.map(c => [c.id, safeColor(c.color)]));
  categoryChips = genres.categories.map(c => filterChip(c, colors.get(c.id), kept.categories.has(c.id)));
  tagChips = orderedTags(genres).map(t => filterChip(t, colors.get(t.category_id) || '#8d95a6', kept.tags.has(t.id)));
  const genreSummary = el('span');
  const genreSearch = el('input', {class: 'filter-search', type: 'search', placeholder: 'Search genres', 'aria-label': 'Search genres'});
  const tagSearch = el('input', {class: 'filter-search', type: 'search', placeholder: 'Search subgenres', 'aria-label': 'Search subgenres'});
  const selectAll = el('input', {type: 'checkbox'});
  const genreMenu = menu('filter', genreSummary, '+', el('div', {class: 'filter-menu-content genre-filter-content'},
    el('div', {class: 'filter-head'}, el('strong', {}, 'Genres'), el('label', {class: 'select-all'}, selectAll, ' Select all')), genreSearch,
    el('div', {class: 'filter-choices chip-list'}, categoryChips.length ? categoryChips.map(c => c.chip) : el('p', {}, 'No curated genres yet.')),
    el('div', {class: 'filter-head subgenre-head'}, el('strong', {}, 'Subgenres')), tagSearch,
    el('div', {class: 'filter-choices chip-list'}, tagChips.length ? tagChips.map(t => t.chip) : el('p', {}, 'No subgenres yet.'))));
  function syncChips() {
    kept.categories = new Set(categoryChips.filter(c => c.input.checked).map(c => c.item.id));
    const matches = (item, search) => item.name.toLowerCase().includes(search.value.trim().toLowerCase());
    for (const c of categoryChips) c.chip.hidden = !matches(c.item, genreSearch);
    for (const t of tagChips) {
      const belongs = !kept.categories.size || kept.categories.has(t.item.category_id);
      if (!belongs) t.input.checked = false;
      t.chip.hidden = !belongs || !matches(t.item, tagSearch);
    }
    kept.tags = new Set(tagChips.filter(t => t.input.checked).map(t => t.item.id));
    const count = kept.categories.size + kept.tags.size;
    genreSummary.textContent = count && count !== categoryChips.length ? `${count} selected` : 'All genres';
    selectAll.checked = categoryChips.length > 0 && kept.categories.size === categoryChips.length;
    selectAll.indeterminate = !selectAll.checked && kept.categories.size > 0;
  }
  genreSearch.addEventListener('input', syncChips);
  tagSearch.addEventListener('input', syncChips);
  for (const {input} of [...categoryChips, ...tagChips]) input.addEventListener('change', () => {syncChips(); schedule();});
  selectAll.addEventListener('change', () => {
    for (const c of categoryChips) c.input.checked = selectAll.checked;
    for (const t of tagChips) t.input.checked = false;
    syncChips(); schedule();
  });
  for (const input of [start, end]) input.addEventListener('change', () => {showDates(); schedule();});
  const menus = [dateMenu, genreMenu];
  for (const item of menus) item.addEventListener('toggle', () => {if (item.open) for (const other of menus) if (other !== item) other.open = false;});
  filters.append(el('p', {class: 'live-label'}, 'WHEN'), dateMenu, el('p', {class: 'live-label'}, 'GENRES'), genreMenu);
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element) || !event.target.closest('.filter-menu')) for (const item of menus) item.open = false;
  }, {signal});
  syncChips(); showDates();
  filtersReady = true;
  await refresh();
}
