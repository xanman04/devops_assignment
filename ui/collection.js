import './badge-board.js';
import {api} from './api.js';
import {el, message, date, icon, safeColor, styled} from './dom.js';
import {poster} from './accounts.js';
import {fromColor, fromPoster, tierColors, tierPalettes} from './palette.js';

function svg(tag, attrs, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

// Assignment 1's chart (accounts/genre_chart.py): one spoke per genre, coloured by the genre, reaching further out the
// more that genre is attended. The chips' clicks are handled by badge-board.js.
export function genreChart(genres, cards) {
  const total = genres.length;
  if (!total) return '';
  const counts = genres.map(genre => cards.filter(card => card.genre === genre.name).length);
  const top = Math.max(0, ...counts), values = counts.map(count => top ? count / top : 0);
  const centre = 160, radius = 112, round = number => Math.round(number * 10) / 10;
  const point = (index, fraction) => {
    const angle = -Math.PI / 2 + 2 * Math.PI * index / total;
    return [centre + radius * fraction * Math.cos(angle), centre + radius * fraction * Math.sin(angle)];
  };
  const points = pairs => pairs.map(pair => pair.map(number => number.toFixed(1)).join(',')).join(' ');
  const shown = values.map((value, i) => point(i, Math.max(value, 0.05))); // a small stub so empty genres stay visible
  const outer = genres.map((_, i) => point(i, 1).map(round));
  const colors = genres.map(genre => safeColor(genre.color));
  const ranked = genres.map((genre, i) => ({name: genre.name, color: colors[i], percent: Math.round(values[i] * 100)}))
    .sort((a, b) => b.percent - a.percent).slice(0, 3).filter(genre => genre.percent > 0);
  const chip = (label, genre, attrs) => el('button', {type: 'button', 'data-genre': genre, ...attrs}, label);
  return el('figure', {class: 'gchart', 'aria-labelledby': 'gchart-caption'},
    svg('svg', {class: 'gchart-svg', viewBox: '22 22 276 276', role: 'img', 'aria-label': `Chart of how much you go out to each of the ${total} genres`},
      ...[0.25, 0.5, 0.75, 1].map(fraction => svg('polygon', {class: 'gchart-ring', points: points(genres.map((_, i) => point(i, fraction)))})),
      ...genres.map((_, i) => svg('line', {class: 'gchart-spoke', x1: centre, y1: centre, x2: outer[i][0], y2: outer[i][1], stroke: colors[i]})),
      ...genres.map((_, i) => svg('polygon', {class: 'gchart-sector', points: points([[centre, centre], shown[i], shown[(i + 1) % total]]), fill: colors[i]})),
      svg('polygon', {class: 'gchart-outline', points: points(shown)}),
      ...genres.flatMap((genre, i) => [
        svg('circle', {class: 'gchart-end', cx: outer[i][0], cy: outer[i][1], r: 3.4, fill: colors[i]}, svg('title', {}, `${genre.name}: ${Math.round(values[i] * 100)}%`)),
        svg('circle', {class: 'gchart-dot', cx: round(shown[i][0]), cy: round(shown[i][1]), r: 2.6, fill: colors[i]})])),
    el('figcaption', {id: 'gchart-caption'}, el('span', {class: 'gchart-title'}, 'Genre chart'),
      ranked.length > 0 && el('span', {class: 'gchart-top', role: 'group', 'aria-label': 'Show badges for one genre'},
        chip('All', '', {class: 'gchart-chip gchart-chip--all', 'aria-pressed': 'true'}),
        ranked.map(genre => styled(chip(genre.name, genre.name, {class: 'gchart-chip', 'aria-pressed': 'false'}), {'--genre': genre.color})))));
}

// Fills Assignment 1's board beside the profile, with its own error message, so a failure leaves the rest usable.
export async function collectionBoard(board, signal, onTotals) {
  const section = el('section', {class: 'grp-section', 'aria-labelledby': 'board-heading'}, message('Loading your collection…'));
  board.append(section);
  let data, genres;
  try {[data, genres] = await Promise.all([api('discovery', '/api/account/collection/', {signal}),
    api('discovery', '/api/genres/', {signal})]);}
  catch (error) {if (!signal.aborted) section.replaceChildren(message(error.message)); return;}
  if (signal.aborted) return;
  onTotals(data.followed, data.cards.length);
  const when = card => `${card.venue} · ${date(card.starts_at, card.timezone, {weekday: undefined, year: undefined, hour: undefined, minute: undefined})}`;
  const events = new Map(data.cards.map(card => [card.event_id, card]));
  const badges = [
    ...data.achievements.map(badge => {
      const proof = badge.event_ids.map(id => events.get(id)).filter(Boolean);
      return {...badge, kind: 'achievement', proof, color: tierColors[badge.tier] || safeColor(''),
        detail: `${proof.length} ${badge.genre ? `${badge.genre} nights` : 'events attended'}`, palette: tierPalettes[badge.tier] || fromColor(safeColor(''))};
    }),
    ...data.cards.map(card => ({...card, kind: 'event', tier: '', proof: [], color: safeColor(card.color), detail: when(card), palette: fromColor(safeColor(card.color))})),
  ];
  // Venue and date on their own lines; the hidden dot keeps the text whole for the opened card.
  const lines = detail => {
    const at = detail.lastIndexOf(' · ');
    return [detail.slice(0, at), el('span', {class: 'badge-dot'}, ' · '), el('span', {class: 'badge-date'}, detail.slice(at + 3))];
  };
  const foil = (tile, palette) => styled(tile, {'--f1': palette[0], '--f2': palette[1], '--f3': palette[2]});
  const tiles = badges.map(badge => {
    const tier = badge.tier.toLowerCase();
    const art = el('span', {class: 'badge-art'}, badge.kind === 'achievement' && icon(`tier-${tier}`, 'badge-glyph'));
    const tile = styled(el('li', {class: `badge-card badge-card--${badge.kind}${tier && ` tier-${tier}`}`, 'data-tier': badge.tier, 'data-genre': badge.genre, tabindex: 0, role: 'button', 'aria-haspopup': 'dialog'},
      art, el('span', {class: 'badge-foil', 'aria-hidden': 'true'}),
      el('span', {class: 'badge-text'}, el('strong', {}, badge.title), el('small', {}, badge.kind === 'event' ? lines(badge.detail) : badge.detail)),
      badge.proof.length > 0 && el('div', {class: 'badge-proof'}, el('b', {}, `Earned from ${badge.proof.length} events`),
        el('ul', {}, badge.proof.map(card => el('li', {}, card.title, ' ', el('small', {}, when(card)))))),
      badge.tier && el('span', {class: 'badge-tier'}, badge.tier)), {'--badge': badge.color});
    return {badge, art, tile: foil(tile, badge.palette)};
  });
  const locked = Array.from({length: Math.max(data.total_slots - badges.length, 0)}, () => el('li', {class: 'badge-slot'}, icon('lock'), el('span', {}, 'Locked')));
  section.replaceChildren(el('div', {class: 'grp-section-head'}, el('h2', {id: 'board-heading'}, data.name)),
    genreChart([...genres.categories].sort((a, b) => a.id - b.id), data.cards),
    el('ul', {class: 'badge-board', 'aria-label': `${data.name}: event cards and achievements`}, tiles.map(item => item.tile), locked,
      el('li', {class: 'badge-empty', hidden: true}, 'No cards for this genre yet.')));
  for (const {badge, art, tile} of tiles) {
    if (badge.kind !== 'event') continue;
    poster({...badge, id: badge.event_id}, (source, image, bundled) => {
      art.style.backgroundImage = `url("${source}")`;
      if (bundled) foil(tile, fromPoster(image, badge.color));
    });
  }
}
