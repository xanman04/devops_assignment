import {api} from './api.js';
import {message, ready} from './dom.js';
import {requireAccount} from './accounts.js';
import {gridFormPage, row, input, select, submitRow, postForm} from './forms.js';

const kinds = [['', '---------'], ['track', 'Track'], ['set', 'Set'], ['artist_page', 'Artist page']];

// #event-references/<event> adds a reference and #event-references/<event>/<reference> edits one; both return to the event.
export async function listeningLinks(root, id, signal) {
  if (!requireAccount(root)) return;
  const base = `/api/events/${id}/references/`;
  const data = await api('discovery', base, {signal});
  if (signal.aborted) return;
  ready(root);
  const wanted = location.hash.split('/')[2];
  const value = wanted ? data.references.find(reference => String(reference.id) === wanted) : {display_order: 0};
  if (!value) {root.append(message('This reference is no longer available.')); return;}
  const form = postForm([
    row('Title:', input('title', 'text', {required: true, maxlength: 200, value: value.title})),
    row('Artist credit:', input('artist_credit', 'text', {required: true, maxlength: 200, value: value.artist_credit})),
    row('Url:', input('url', 'url', {required: true, maxlength: 2048, value: value.url})),
    row('Kind:', select('kind', kinds, value.kind, {required: true})),
    row('Display order:', input('display_order', 'number', {required: true, min: 0, max: 2147483647, step: 1, value: value.display_order})),
  ], async fields => {
    const values = Object.fromEntries(fields);
    values.display_order = Number(values.display_order);
    await api('discovery', wanted ? `${base}${value.id}/` : base, {method: wanted ? 'PUT' : 'POST', data: values, signal});
    if (!signal.aborted) location.hash = `event/${id}`;
  }, {actions: submitRow('Save')});
  root.append(gridFormPage('Music listening reference', '', form));
}
