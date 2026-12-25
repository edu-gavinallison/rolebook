// The board, from To apply to Offer, and the finished roles.
import { h } from '../dom.js';
import { state } from '../live.js';
import { addRole, head, MOST_SHOWN, roleLink, showAll, showAllButton } from '../parts.js';
import { BOARD, dayDiff, DONE, nearDay, shortDate } from '../words.js';

let phoneStage = 'to_apply';
export function boardScreen(wanted) {
  const all = { ...BOARD, ...DONE };
  if (wanted in BOARD) phoneStage = wanted;
  const showDone = wanted === 'done';
  const stages = showDone ? DONE : BOARD;
  if (!(phoneStage in stages)) phoneStage = Object.keys(stages)[0];
  const columns = Object.entries(stages).map(([key, label]) => {
    const jobs = state.jobs.filter((j) => j.stage === key);
    return h(
      'section',
      { class: `column${key === phoneStage ? ' shown' : ''}`, 'data-stage': key },
      h('h2', {}, label, h('span', {}, String(jobs.length))),
      jobs.length
        ? h('ul', {}, jobs.slice(0, showAll.has(key) ? undefined : MOST_SHOWN).map(tile))
        : h('p', { class: 'empty small' }, key === 'to_apply' ? 'Jobs move here once their résumé is ready.' : 'None'),
      showAllButton(key, jobs.length),
    );
  });
  const picker = h(
    'select',
    {
      'aria-label': 'Stage to show',
      onchange: (e) => {
        phoneStage = e.target.value;
        for (const c of columns) c.classList.toggle('shown', c.dataset.stage === phoneStage);
      },
    },
    Object.keys(stages).map((k) =>
      h(
        'option',
        { value: k, selected: k === phoneStage },
        `${all[k]} (${state.jobs.filter((j) => j.stage === k).length})`,
      ),
    ),
  );
  return [
    head(
      showDone ? 'Finished roles' : 'Board',
      null,
      h(
        'a',
        { class: 'button', href: showDone ? '#/board' : '#/board/done' },
        showDone ? 'Back to the board' : 'Finished roles',
      ),
      h('button', { class: 'primary', onclick: addRole }, 'Add a role'),
    ),
    h('div', { class: 'stage-tabs' }, picker),
    h('div', { class: 'board' }, columns),
  ];
}
function tile(j) {
  const foot =
    j.stage === 'to_apply' && j.live_status === 'closed'
      ? h('p', { class: 'foot bad' }, 'Posting closed')
      : j.next_step && j.next_date
        ? h(
            'p',
            { class: `foot ${dayDiff(j.next_date) <= 0 ? 'warn' : 'quiet'}` },
            `${j.next_step} · ${nearDay(j.next_date)}`,
          )
        : j.stage === 'applied' && j.applied_on
          ? h('p', { class: 'foot quiet' }, `Applied ${shortDate(j.applied_on)}`)
          : j.kit_status === 'ready' && ['new', 'to_apply'].includes(j.stage)
            ? h('p', { class: 'foot good' }, 'Résumé ready')
            : null;
  return h(
    'li',
    { class: 'tile' },
    roleLink(j),
    h(
      'p',
      { class: 'quiet' },
      j.company,
      j.score != null && ['new', 'to_apply'].includes(j.stage) && ` · Fit ${j.score}`,
    ),
    j.location && h('p', { class: 'quiet' }, j.location),
    foot,
  );
}
