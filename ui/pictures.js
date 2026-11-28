// Profile pictures for people marked by avatar(). Only bundled files exist (ADR 10). The letter stays until a
// picture has loaded, and also when Discovery cannot answer, so there is never a broken image.
import {api, currentUser} from './api.js';
import {el} from './dom.js';

const paths = new Map(); // Person id to a path under assets/, or '' for no picture.
const loaded = new Map(); // Pictures that have loaded once, so a redrawn chat shows them without the letter first.
const wanted = new Set(); // Ids being asked for.
let retryAfter = 0;
window.addEventListener('sessionchange', () => {paths.clear(); retryAfter = 0;});

export function bundledPicture(path) {
  return /^demo\/avatars\/[a-z0-9_]+\.webp$/.test(path || '') ? `assets/${path}` : '';
}
export function showPicture(holder, path, alt = '') {
  const source = bundledPicture(path);
  if (!source || holder.querySelector('img')) return;
  if (loaded.has(source)) {
    const copy = loaded.get(source).cloneNode();
    copy.alt = alt;
    holder.replaceChildren(copy);
    return;
  }
  const image = el('img', {alt});
  image.addEventListener('load', () => {
    loaded.set(source, image);
    if (!holder.querySelector('img')) holder.replaceChildren(image);
  }, {once: true});
  image.src = source;
}
export async function pictures(root, signal) {
  const people = () => [...root.querySelectorAll('.grp-avatar[data-person]')];
  const show = () => {for (const holder of people()) showPicture(holder, paths.get(Number(holder.dataset.person)));};
  show();
  // As in Assignment 1, only signed-in people see pictures. After a failure, leave Discovery alone for a while.
  if (!currentUser() || Date.now() < retryAfter) return;
  const missing = [...new Set(people().map(holder => Number(holder.dataset.person)))]
    .filter(id => id > 0 && !paths.has(id) && !wanted.has(id)).slice(0, 50);
  if (!missing.length) return;
  for (const id of missing) wanted.add(id);
  const account = currentUser().id;
  try {
    // Not tied to the page's signal: another drawing of the same people may be waiting for this answer.
    const {avatars} = await api('discovery', `/api/people/avatars/?ids=${missing.join(',')}`, {quick: true});
    if (currentUser()?.id !== account) return;
    for (const id of missing) paths.set(id, avatars[id] || '');
    if (!signal?.aborted) show();
  } catch {retryAfter = Date.now() + 30000;} // The letters stay.
  finally {for (const id of missing) wanted.delete(id);}
}
