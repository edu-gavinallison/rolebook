// Today: what's new, what's waiting on you, and what Rolebook did.
import { h, icon } from '../dom.js';
import { state } from '../live.js';
import { about, addRole, card, everythingButton, fitScore, head, searchButton, setupNotice } from '../parts.js';
import { ago, count, dayDiff, nearDay, PARTS, STAGES } from '../words.js';

/** What Rolebook will do without being asked. */
function routine() {
  const { companyCheck: c, autopilot: a, spentToday } = state.schedule;
  if (!c.enabled) return 'The daily check is off. Press "Find and prepare jobs" whenever you like.';
  const check = `Each day at ${c.time}: look for new roles in ${state.companyCount ? `a list of ${state.companyCount.toLocaleString()} companies` : 'the company list'}`;
  if (!a.enabled || !a.rolesPerDay) return `${check}.`;
  return `${check}, then prepare the best ${a.rolesPerDay === 1 ? 'role' : `${a.rolesPerDay} roles`}. AI use today: $${spentToday.toFixed(2)} of $${a.maxCostPerDayUsd.toFixed(2)}.`;
}

export function todayScreen() {
  const { jobs, contacts, events } = state;
  const active = jobs.filter((j) => j.stage in STAGES);
  const isNew = jobs.filter((j) => j.stage === 'new');
  const ranked = isNew.filter((j) => j.score != null);
  const fresh = (ranked.length ? ranked : isNew).slice(0, 5);
  const due = active
    .filter((j) => j.next_step && j.next_date && dayDiff(j.next_date) <= 3)
    .sort((a, b) => a.next_date.localeCompare(b.next_date));
  const ready = active.filter(
    (j) =>
      j.kit_status === 'ready' &&
      ['new', 'to_apply'].includes(j.stage) &&
      j.live_status !== 'closed' &&
      !due.includes(j),
  );
  const people = contacts.filter((c) => c.status === 'to_contact');
  const todo = [
    ...due.map((j) =>
      h(
        'li',
        { class: 'todo' },
        h(
          'div',
          {},
          h('a', { href: `#/role/${j.id}` }, j.next_step),
          h('p', { class: 'quiet small' }, `${j.title}, ${j.company}`),
        ),
        h('span', { class: dayDiff(j.next_date) <= 0 ? 'warn' : 'quiet' }, nearDay(j.next_date)),
      ),
    ),
    ...ready.map((j) =>
      h(
        'li',
        { class: 'todo' },
        h(
          'div',
          {},
          h('a', { href: `#/role/${j.id}` }, 'Read your tailored résumé, then apply'),
          h('p', { class: 'quiet small' }, `${j.title}, ${j.company}`),
        ),
      ),
    ),
    people.length > 0 &&
      h(
        'li',
        { class: 'todo' },
        h(
          'div',
          {},
          h('a', { href: '#/people' }, `Send ${count(people.length, 'drafted message')}`),
          h(
            'p',
            { class: 'quiet small' },
            people
              .slice(0, 3)
              .map((p) => p.name)
              .join(', '),
          ),
        ),
      ),
  ].filter(Boolean);
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return [
    head(`${hello}${state.name ? `, ${state.name.split(' ')[0]}` : ''}`, routine(), searchButton(), everythingButton()),
    setupNotice(),
    h(
      'ul',
      { class: 'card stages', 'aria-label': 'Roles by stage' },
      Object.entries(STAGES).map(([key, label]) =>
        h(
          'li',
          {},
          h(
            'a',
            { href: key === 'new' ? '#/new' : `#/board/${key}` },
            h('b', {}, String(jobs.filter((j) => j.stage === key).length)),
            label,
          ),
        ),
      ),
    ),
    h(
      'div',
      { class: 'split' },
      h(
        'div',
        { class: 'stack' },
        card(
          'Best new matches',
          fresh.length
            ? [
                h(
                  'ul',
                  { class: 'list' },
                  fresh.map((j) => h('li', { class: 'role' }, fitScore(j), about(j))),
                ),
                isNew.length > fresh.length &&
                  h('p', { class: 'field' }, h('a', { href: '#/new' }, `See all ${isNew.length} new jobs`)),
              ]
            : h(
                'div',
                { class: 'empty' },
                h('p', {}, 'No new roles yet. Press "Find and prepare jobs", or add one you\'ve found.'),
                h('div', { class: 'row' }, h('button', { onclick: addRole }, 'Add a role')),
              ),
        ),
      ),
      h(
        'div',
        { class: 'stack' },
        card(
          'Waiting on you',
          todo.length ? h('ul', { class: 'list' }, todo) : h('p', { class: 'quiet' }, 'Nothing right now.'),
        ),
        card(
          'Recent activity',
          events.length
            ? h('ul', { class: 'list activity' }, events.slice(0, 6).map(eventRow))
            : h('p', { class: 'quiet' }, 'What Rolebook does will show up here.'),
        ),
      ),
    ),
  ];
}
const eventRow = (e) =>
  h(
    'li',
    { class: `p-${e.part}` },
    icon(e.part),
    h(
      'div',
      {},
      h('span', { class: e.level === 'warn' ? 'warn' : 'words' }, e.message),
      h('p', { class: 'quiet small' }, `${PARTS[e.part]}, ${ago(e.created_at)}`),
    ),
  );
