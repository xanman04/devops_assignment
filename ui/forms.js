// Assignment 1's form.html, field by field: label, Required/Optional tag, control, help text.
import './multi-picker.js';
import './tag-filter.js';
import {el, formAction} from './dom.js';

// back: an optional .detail-back link before the title.
export function formPage(title, hint, ...children) {
  const back = children[0]?.classList?.contains('detail-back') && children.shift();
  return el('section', {class: 'narrow form-page'}, back, el('h1', {}, title), hint && el('p', {class: 'muted'}, hint), ...children);
}
export function gridFormPage(...args) {
  const section = formPage(...args);
  section.classList.add('form-page--grid');
  return section;
}

// control: the input, select or textarea; pair: a second control on the same line (the time of a date).
// The accessible name is the label alone, so the Required/Optional tag is not read as part of it.
export function row(label, control, {help = '', tag = '', pair = null} = {}) {
  const id = control.id || `id_${control.name}`;
  control.id = id;
  control.setAttribute('aria-label', label.replace(/:$/, ''));
  if (help) control.setAttribute('aria-describedby', `${id}_helptext`);
  return el('p', {}, el('label', {for: id}, label, tag && el('span', {class: `field-tag field-tag--${tag === 'Required' ? 'req' : 'opt'}`}, tag)),
    control, pair, help && el('span', {class: 'helptext', id: `${id}_helptext`}, help));
}
export const input = (name, type = 'text', attrs = {}) => el('input', {name, type, ...attrs});
export function textarea(name, value = '', attrs = {}) {
  return el('textarea', {name, rows: 10, ...attrs}, value);
}
export function select(name, options, selected, attrs = {}) {
  return el('select', {name, ...attrs}, options.map(([value, label, data = {}]) => el('option',
    {value, selected: Array.isArray(selected) ? selected.includes(value) : String(value) === String(selected ?? ''), ...data}, label)));
}
// A date and Assignment 1's quarter-hour, 24-hour time list; a saved time off the quarter hour stays on offer.
export function dateTimeRow(label, name, value, help, required = true) {
  const [day = '', time = ''] = (value || '').split('T');
  const times = Array.from({length: 96}, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String(i % 4 * 15).padStart(2, '0')}`);
  if (time && !times.includes(time)) {times.push(time); times.sort();}
  return row(label, input(`${name}_0`, 'date', {required, value: day}), {help,
    pair: select(`${name}_1`, [['', '--:--'], ...times.map(item => [item, item])], time, {class: 'time-select', required, 'aria-label': `${label.replace(/:$/, "")} time`})});
}

export function submitRow(label, ...more) {
  return el('div', {class: 'form-actions'}, el('button', {type: 'submit'}, label), ...more);
}
// save() receives the FormData; its error text appears under the form's fields.
export function postForm(rows, save, {actions} = {}) {
  const status = el('p', {class: 'ui-form-status', role: 'status'});
  return formAction(el('form', {}, rows, actions, status), save);
}
export function wireForm() {
  window.initializeTagFilter(); // First, so the pickers land between a list and its note, as in Assignment 1.
  window.initializePickers();
}
