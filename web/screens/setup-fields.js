// The boxes on the settings form. Each one shows a setting and notes a change in `draft.changes` until you save.
import { h } from '../dom.js';
import { draft, labelled, quiet } from './setup-shared.js';

/** The box for a setting, by its path in the file, such as `search.roles`. */
export const boxId = (path) => `set-${path.replaceAll('.', '-')}`;

/** `saved` holds the settings in use, and `examples` what to suggest in an empty box. */
export function settingFields(form, saved, examples) {
  const at = (o, path) => path.split('.').reduce((v, k) => v[k], o);
  const now = (path) => (path in draft.changes ? draft.changes[path] : at(saved, path));
  const set = (path, value) => {
    if (JSON.stringify(value) === JSON.stringify(at(saved, path))) delete draft.changes[path];
    else draft.changes[path] = value;
    if (Object.keys(draft.changes).length) form.dataset.changed = '1';
    else delete form.dataset.changed;
  };
  const example = (path) => {
    const v = at(examples, path);
    return Array.isArray(v) ? v.slice(0, 4).join('\n') : v;
  };
  const text = (path, label, hint, props = {}) =>
    labelled(
      boxId(path),
      label,
      h('input', {
        id: boxId(path),
        value: now(path),
        placeholder: example(path) ? `Such as ${example(path)}` : '',
        oninput: (e) => set(path, e.target.value.trim()),
        ...props,
      }),
      hint,
    );
  const lines = (path, label, hint) =>
    labelled(
      boxId(path),
      label,
      h('textarea', {
        id: boxId(path),
        value: now(path).join('\n'),
        placeholder: example(path) ? `Such as:\n${example(path)}` : '',
        oninput: (e) =>
          set(
            path,
            e.target.value
              .split('\n')
              .map((x) => x.trim())
              .filter(Boolean),
          ),
      }),
      hint,
    );
  const number = (path, label, hint, props) =>
    labelled(
      boxId(path),
      label,
      h('input', {
        id: boxId(path),
        type: 'number',
        value: now(path),
        oninput: (e) => set(path, e.target.value === '' ? null : Number(e.target.value)),
        ...props,
      }),
      hint,
    );
  const tick = (path, label, hint) =>
    h(
      'div',
      { class: 'field tick' },
      h('input', {
        id: boxId(path),
        type: 'checkbox',
        checked: now(path),
        onchange: (e) => set(path, e.target.checked),
      }),
      h('div', {}, h('label', { htmlFor: boxId(path) }, label), hint && quiet(hint)),
    );
  const pick = (path, label, options) =>
    labelled(
      boxId(path),
      label,
      h(
        'select',
        { id: boxId(path), onchange: (e) => set(path, e.target.value) },
        options.map(([v, l]) => h('option', { value: v, selected: v === now(path) }, l)),
      ),
    );
  return { text, lines, number, tick, pick };
}
