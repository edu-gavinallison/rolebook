// Setup, step three: a page about you, made from six answers or written by hand.
import { h } from '../dom.js';
import { call, redraw } from '../live.js';
import { button, draft, labelled, quiet, saved } from './setup-shared.js';

export function aboutStep(setup) {
  if (draft.about?.step === 'draft') return checkDraft(setup);
  return !draft.about && setup.done.about ? savedAbout(setup) : questions(setup);
}

function savedAbout(setup) {
  return [
    quiet('Used to judge how well a job fits, and to help with your résumé and messages.'),
    setup.byHand('about', 'about.md', true),
    setup.error,
    h(
      'div',
      { class: 'row field' },
      button('Answer the questions instead', () => {
        draft.about = { step: 'ask', answers: {} };
        redraw();
      }),
    ),
  ];
}

function checkDraft(setup) {
  const box = h('textarea', {
    id: 'about-draft',
    class: 'code short',
    value: draft.about.text,
    'data-changed': '1',
    oninput: () => (draft.about.text = box.value),
  });
  return [
    labelled('about-draft', 'Your draft', box, 'These are your own words under headings. Change anything you like.'),
    setup.error,
    h(
      'div',
      { class: 'row field' },
      setup.step(
        'Save',
        async () => {
          await call('files/about', 'PUT', { text: box.value });
          draft.about = null;
          await saved('Saved.');
        },
        { class: 'primary' },
      ),
      button('Back to the questions', () => {
        draft.about = { step: 'ask', answers: draft.about.answers };
        redraw();
      }),
    ),
  ];
}

function questions(setup) {
  const answers = draft.about?.answers ?? {};
  const box = h(
    'div',
    {},
    setup.data.questions.map((q) =>
      labelled(
        `q-${q.id}`,
        q.ask,
        h('textarea', {
          id: `q-${q.id}`,
          class: 'answer',
          value: answers[q.id] ?? '',
          placeholder: `Such as: ${q.hint}`,
          oninput: (e) => {
            answers[q.id] = e.target.value;
            draft.about = Object.values(answers).some((x) => x.trim()) ? { step: 'ask', answers } : null;
            if (draft.about) box.dataset.changed = '1';
            else delete box.dataset.changed;
          },
        }),
      ),
    ),
  );
  if (draft.about) box.dataset.changed = '1';
  return [
    h('p', {}, 'Answer what you can, in your own words. Short is fine, and you can skip any.'),
    quiet(
      'Your answers become the page Claude reads about you. Leave out ID numbers, passwords and your home address.',
    ),
    box,
    setup.error,
    h(
      'div',
      { class: 'row field' },
      setup.step(
        'Make my draft',
        async () => {
          const { text } = await call('about-draft', 'POST', answers);
          draft.about = { step: 'draft', answers, text };
          redraw();
        },
        { class: 'primary' },
      ),
      button('Write it myself', () => {
        draft.about = {
          step: 'draft',
          answers,
          text: '# About me\n\n- \n\n## What I want\n\n- \n\n## Watch out for\n\n- \n',
        };
        redraw();
      }),
      setup.done.about &&
        button(
          'Cancel',
          () => {
            draft.about = null;
            redraw();
          },
          { class: 'plain' },
        ),
    ),
  ];
}
