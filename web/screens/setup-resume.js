// Setup, step one: add a résumé, fix what was read, and compare the sorted version with the original.
import { h } from '../dom.js';
import { call, redraw, state } from '../live.js';
import { count } from '../words.js';
import { button, draft, labelled, quiet, saved } from './setup-shared.js';

export function resumeStep(setup) {
  if (!draft.resume) return addResume(setup);
  return draft.resume.step === 'read' ? readResume(setup) : checkResume(setup);
}

const useText = (original) => {
  draft.resume = { step: 'read', original };
  redraw();
};
async function readFile(file) {
  if (!file) return;
  if (file.size > 5_000_000) throw new Error('That file is larger than 5 MB. Copy the text and paste it instead.');
  useText((await call('resume-file', 'POST', file)).text);
}
function addResume(setup) {
  const input = h('input', {
    type: 'file',
    id: 'resume-file',
    accept: '.pdf,.docx,.txt,.md',
    class: 'file',
    onchange: () => take(input.files[0]),
  });
  const take = async (file) => {
    setup.error.textContent = '';
    try {
      await readFile(file);
    } catch (e) {
      setup.error.textContent = e.message;
    }
    input.value = '';
  };
  const zone = h(
    'div',
    {
      class: 'drop',
      ondragover: (e) => {
        e.preventDefault();
        zone.classList.add('over');
      },
      ondragleave: () => zone.classList.remove('over'),
      ondrop: (e) => {
        e.preventDefault();
        zone.classList.remove('over');
        take(e.dataTransfer.files[0]);
      },
    },
    input,
    h('label', { htmlFor: 'resume-file', class: 'button primary' }, 'Choose a file'),
    h('p', {}, 'or drop your résumé here'),
    quiet("PDF, Word (.docx) or text, up to 5 MB. It's read on this computer, and the file isn't kept."),
  );
  const pasted = h('textarea', { id: 'pasted', 'aria-label': 'Résumé text' });
  return [
    setup.done.resume &&
      quiet(
        'You have a résumé saved. Adding another replaces it once you save. The old one is kept as resume.backup.md.',
      ),
    h('div', { class: 'field' }, zone),
    setup.data.sample &&
      h(
        'div',
        { class: 'row field' },
        button("Try it with Alex's résumé", () => useText(setup.data.sample)),
      ),
    h(
      'details',
      { class: 'field' },
      h('summary', {}, 'Paste the text instead'),
      pasted,
      h(
        'div',
        { class: 'row field' },
        setup.step('Use this text', async () => {
          if (!pasted.value.trim()) throw new Error('Paste your résumé first.');
          useText(pasted.value);
        }),
      ),
    ),
    setup.error,
    setup.done.resume && setup.byHand('resume', 'resume.md', true),
  ];
}
function readResume(setup) {
  const box = h('textarea', {
    id: 'original',
    class: 'code',
    value: draft.resume.original,
    'data-changed': '1',
    oninput: () => (draft.resume.original = box.value),
  });
  const lost = (draft.resume.original.match(/\ufffd/g) ?? []).length;
  const sort = (how) => async (b) => {
    const label = b.textContent;
    if (how === 'claude') b.textContent = 'Working. This takes up to a minute…';
    try {
      const answer = await call('resume-layout', 'POST', { text: box.value, with: how });
      draft.resume = { step: 'check', ...answer };
    } finally {
      b.textContent = label;
    }
    redraw();
  };
  const noClaude = state.aiProblem;
  return [
    labelled(
      'original',
      'What Rolebook read',
      box,
      'Fix anything that came out wrong. The next step sorts this text into sections.',
    ),
    lost > 0 &&
      h(
        'p',
        { class: 'warn field' },
        `${count(lost, 'letter')} couldn't be read and ${lost === 1 ? 'shows' : 'show'} as \ufffd. Type the right ${lost === 1 ? 'one' : 'ones'} in.`,
      ),
    h(
      'div',
      { class: 'choices field' },
      h(
        'div',
        {},
        setup.step('Sort it with Claude', sort('claude'), {
          class: noClaude ? '' : 'primary',
          disabled: Boolean(noClaude),
        }),
        quiet(
          state.demo
            ? 'The demo answers by itself and sends nothing.'
            : noClaude
              ? 'Not connected yet. See "Claude use" on this page.'
              : 'Best result. Sends this text to Claude, contact details included. Costs about $0.04.',
        ),
      ),
      h(
        'div',
        {},
        setup.step('Sort it without AI', sort('rules'), { class: noClaude ? 'primary' : '' }),
        quiet('Free, and nothing leaves this computer. Expect to fix a few lines.'),
      ),
    ),
    setup.error,
    h(
      'div',
      { class: 'row field' },
      button(
        'Start over',
        () => {
          draft.resume = null;
          redraw();
        },
        { class: 'plain' },
      ),
    ),
  ];
}
function checkResume(setup) {
  const notes = h('div', { class: 'field', role: 'status' });
  const lines = (title, items) =>
    items.length > 0 &&
    h(
      'div',
      { class: 'field' },
      h('h3', {}, title),
      h(
        'ul',
        { class: 'checks' },
        items.map((x) => h('li', {}, h('span', {}, x))),
      ),
    );
  const showNotes = () =>
    notes.replaceChildren(
      ...[
        draft.resume.problem
          ? h('p', { class: 'bad' }, draft.resume.problem)
          : draft.resume.changed.length || draft.resume.leftOut.length
            ? h('p', { class: 'warn' }, 'Look at these before you save.')
            : h(
                'p',
                { class: 'good' },
                'Every word matches your original, and nothing is missing. Check that each line is under the right job.',
              ),
        lines('Not word for word in your original', draft.resume.changed),
        lines('In your original, but not in the new version', draft.resume.leftOut),
      ].filter(Boolean),
    );
  let timer;
  const box = h('textarea', {
    id: 'sorted',
    class: 'code',
    value: draft.resume.markdown,
    'data-changed': '1',
    oninput: () => {
      draft.resume.markdown = box.value;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const asked = box.value;
        const answer = await call('resume-check', 'POST', { markdown: asked, original: draft.resume?.original }).catch(
          () => null,
        );
        if (answer && draft.resume && draft.resume.markdown === asked) {
          Object.assign(draft.resume, answer);
          showNotes();
        }
      }, 400);
    },
  });
  showNotes();
  return [
    h('p', {}, 'Compare the two, and change anything you like in the sorted one. Nothing is saved yet.'),
    notes,
    h(
      'div',
      { class: 'compare field' },
      h(
        'div',
        {},
        h('label', { htmlFor: 'before' }, 'Your original'),
        h('textarea', { id: 'before', class: 'code', readOnly: true, value: draft.resume.original }),
      ),
      h('div', {}, h('label', { htmlFor: 'sorted' }, 'Sorted for Rolebook'), box),
    ),
    quiet('# is your name, ## a section, ### a job or school with | between its parts, and - a bullet.'),
    setup.error,
    h(
      'div',
      { class: 'row field' },
      setup.step(
        'Save as my résumé',
        async () => {
          await call('files/resume', 'PUT', { text: box.value });
          draft.resume = null;
          if (!setup.done.settings) draft.tab = 'settings';
          await saved('Résumé saved.');
        },
        { class: 'primary' },
      ),
      button('Back', () => {
        draft.resume = { step: 'read', original: draft.resume.original };
        redraw();
      }),
      button(
        'Start over',
        () => {
          draft.resume = null;
          redraw();
        },
        { class: 'plain' },
      ),
    ),
  ];
}
