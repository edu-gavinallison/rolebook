// New jobs, in groups by how well they fit.
import { h } from '../dom.js';
import { act, call, poll, state, working } from '../live.js';
import {
  about,
  addRole,
  card,
  everythingButton,
  fitScore,
  head,
  MOST_SHOWN,
  setupNotice,
  showAll,
  showAllButton,
} from '../parts.js';

/** From this score up, Rolebook prepares roles by itself. The same number as GOOD_FIT in server/autopilot.ts. */
const GOOD_FIT = 65;
const GROUPS = [
  ['good', 'Good fits', 'Rolebook prepares the best of these each day.', (j) => j.score >= GOOD_FIT],
  [
    'maybe',
    'Worth a look',
    'Part of the job fits. Rolebook leaves these to you.',
    (j) => j.score != null && j.score < GOOD_FIT,
  ],
  [
    'unranked',
    'Not ranked yet',
    "Rolebook ranks up to 100 each time it runs, newest first. Ones that don't fit are taken off this list.",
    (j) => j.score == null,
  ],
];
let jobFilter = '';
export function newScreen() {
  const jobs = state.jobs.filter((j) => j.stage === 'new');
  const tailor = (j) =>
    act(
      () => call(`jobs/${j.id}/kit`, 'POST'),
      "Working on your résumé. The job moves to your board when it's ready.",
    ).then(poll);
  const row = (j) => {
    const building = working(`kit-${j.id}`);
    return h(
      'li',
      { class: 'role' },
      fitScore(j),
      h(
        'div',
        {},
        about(j),
        j.kit_status === 'failed' &&
          !building &&
          h('p', { class: 'warn small' }, "The résumé couldn't be made. Open the job to see why."),
      ),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            disabled: building,
            'aria-label': `Tailor my résumé for ${j.title} at ${j.company}`,
            onclick: () => tailor(j),
          },
          building ? 'Working…' : 'Tailor my résumé',
        ),
        h(
          'button',
          {
            class: 'plain',
            disabled: building,
            'aria-label': `Pass on ${j.title} at ${j.company}`,
            onclick: () =>
              act(
                () => call(`jobs/${j.id}`, 'PATCH', { stage: 'passed' }),
                `Passed on ${j.company}. It's under Finished roles on the board.`,
              ),
          },
          'Pass',
        ),
      ),
    );
  };
  const lists = h('div', { class: 'stack' });
  const fill = () => {
    const words = jobFilter.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = jobs.filter((j) =>
      words.every((w) => `${j.title} ${j.company} ${j.location ?? ''}`.toLowerCase().includes(w)),
    );
    const cards = GROUPS.map(([key, title, note, belongs]) => [key, title, note, hits.filter(belongs)])
      .filter(([, , , list]) => list.length)
      .map(([key, title, note, list]) =>
        card(
          `${title} (${list.length})`,
          h('p', { class: 'quiet small group-note' }, note),
          h('ul', { class: 'list' }, list.slice(0, showAll.has(key) ? undefined : MOST_SHOWN).map(row)),
          showAllButton(key, list.length),
        ),
      );
    lists.replaceChildren(
      ...(cards.length ? cards : [card(null, h('p', { class: 'quiet' }, 'No new jobs match that.'))]),
    );
  };
  fill();
  return [
    head(
      'New jobs',
      'Jobs move to your board once their résumé is ready.',
      h('button', { onclick: addRole }, 'Add a role'),
      everythingButton(),
    ),
    setupNotice(),
    jobs.length
      ? [
          h(
            'div',
            { class: 'find' },
            h('label', { htmlFor: 'job-filter' }, 'Find by title, company or place'),
            h('input', {
              id: 'job-filter',
              type: 'search',
              value: jobFilter,
              oninput: (e) => {
                jobFilter = e.target.value;
                fill();
              },
            }),
          ),
          lists,
        ]
      : h(
          'section',
          { class: 'card empty' },
          h('p', {}, 'No new jobs right now. Press "Find and prepare jobs", or add one you\'ve found.'),
        ),
  ];
}
