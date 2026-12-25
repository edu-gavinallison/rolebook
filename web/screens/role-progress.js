// Where a role stands: its stage, and your next step and notes, which save by themselves.
import { h } from '../dom.js';
import { call, reload } from '../live.js';
import { DONE, STAGES } from '../words.js';

export function stageBox(j, save) {
  return h(
    'select',
    {
      id: 'stage',
      onchange: (e) => {
        const to = e.target.value;
        save({ stage: to }, `Moved to ${{ ...STAGES, ...DONE }[to]}.`);
      },
    },
    Object.entries({ ...STAGES, ...DONE }).map(([v, l]) => h('option', { value: v, selected: v === j.stage }, l)),
  );
}

/** `save` sends what was typed right away and says whether that worked. `forget` drops it, for a role being deleted. */
export function nextStep(j) {
  // These save by themselves, so there is no button to forget.
  const saved = h('p', { class: 'quiet small field', role: 'status' }, 'Saves as you type.');
  const tell = (text, bad = false) => {
    saved.textContent = text;
    saved.className = `${bad ? 'bad' : 'quiet'} small field`;
  };
  const typed = () => Object.fromEntries(new FormData(next));
  /** What Rolebook has now. Only what you changed is sent, so a page left open elsewhere can't undo it. */
  const known = { next_step: j.next_step ?? '', next_date: j.next_date ?? '', notes: j.notes ?? '' };
  let typing;
  const saveTyped = async () => {
    clearTimeout(typing);
    if (!next.dataset.changed) return true;
    const sent = typed();
    const changed = Object.keys(known).filter((name) => sent[name] !== known[name]);
    try {
      if (changed.length) {
        const pick = (from) => Object.fromEntries(changed.map((name) => [name, from[name]]));
        await call(`jobs/${j.id}`, 'PATCH', { ...pick(sent), was: pick(known) });
        Object.assign(known, pick(sent));
      }
      await reload();
    } catch (e) {
      tell(`Not saved. ${e.message}`, true);
      return false;
    }
    if (JSON.stringify(sent) === JSON.stringify(typed())) {
      delete next.dataset.changed;
      tell('Saved.');
    }
    return true;
  };
  const next = h(
    'form',
    {
      oninput: () => {
        next.dataset.changed = '1';
        tell('Saving…');
        clearTimeout(typing);
        typing = setTimeout(saveTyped, 600);
      },
      onsubmit: (e) => {
        e.preventDefault();
        saveTyped();
      },
    },
    h(
      'div',
      { class: 'field' },
      h('label', { htmlFor: 'next_step' }, 'Next step'),
      h('input', { id: 'next_step', name: 'next_step', value: j.next_step ?? '' }),
    ),
    h(
      'div',
      { class: 'field' },
      h('label', { htmlFor: 'next_date' }, 'By'),
      h('input', { id: 'next_date', name: 'next_date', type: 'date', value: j.next_date ?? '' }),
    ),
    h(
      'div',
      { class: 'field' },
      h('label', { htmlFor: 'notes' }, 'Notes'),
      h('textarea', { id: 'notes', name: 'notes', value: j.notes ?? '' }),
    ),
    saved,
  );

  return { form: next, save: saveTyped, forget: () => clearTimeout(typing) };
}
