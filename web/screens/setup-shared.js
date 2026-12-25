// What the steps of the Setup screen share: the work that isn't saved yet, and the pieces every step is made of.
import { h } from '../dom.js';
import { call, refresh, toast } from '../live.js';

/** Unsaved work and the open step. They outlive a redraw, so nothing typed is lost. */
export const draft = {
  tab: null,
  resume: null, // { step: 'read' | 'check', original, markdown, problem, changed, leftOut }
  about: null, // { step: 'ask' | 'draft', answers, text }
  raw: {}, // file → text being edited by hand
  changes: {}, // settings path → new value
};
export const unsaved = () =>
  Boolean(draft.resume || draft.about || Object.keys(draft.raw).length || Object.keys(draft.changes).length);
export const forget = () => Object.assign(draft, { resume: null, about: null, raw: {}, changes: {} });

export const quiet = (text) => h('p', { class: 'quiet small' }, text);
export const button = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, label);
export const saved = async (what) => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  document.querySelectorAll('[data-changed]').forEach((el) => el.removeAttribute('data-changed'));
  toast(what);
  await refresh(true);
};
export const labelled = (id, label, control, hint) =>
  h('div', { class: 'field' }, h('label', { htmlFor: id }, label), hint && quiet(hint), control);

/**
 * What each step is given: `data` from the server, which steps are `done`, one place on the page for an `error`, and two
 * things that show their problems there.
 */
export function startSetup(data, done) {
  const error = h('p', { class: 'bad field', role: 'alert' });
  /** Run a step, with its button switched off meanwhile, and show any problem beside it. */
  const step = (label, run, props = {}) => {
    const b = button(
      label,
      async () => {
        error.textContent = '';
        b.disabled = true;
        try {
          await run(b);
        } catch (e) {
          error.textContent = e.message;
        }
        b.disabled = false;
      },
      props,
    );
    return b;
  };
  /** Edit a file as text, for people who like that. */
  const byHand = (file, name, open) => {
    const box = h('textarea', {
      id: `file-${file}`,
      class: 'code',
      'aria-label': name,
      value: draft.raw[file] ?? data.files[file].text,
      spellcheck: file !== 'settings',
      oninput: () => {
        draft.raw[file] = box.value;
        box.dataset.changed = '1';
      },
    });
    if (draft.raw[file] != null) box.dataset.changed = '1';
    return h(
      'details',
      { class: 'field', open: open || draft.raw[file] != null },
      h('summary', {}, file === 'settings' ? 'Edit the whole file' : `Edit ${name} as text`),
      file === 'settings' &&
        quiet('Every option, with a note beside each one. docs/configuration.md explains them all.'),
      box,
      h(
        'div',
        { class: 'row field' },
        step('Save this text', async () => {
          await call(`files/${file}`, 'PUT', { text: box.value });
          delete draft.raw[file];
          await saved('Saved.');
        }),
      ),
    );
  };
  return { data, done, error, step, byHand };
}
