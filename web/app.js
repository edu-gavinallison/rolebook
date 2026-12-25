// The Rolebook app: plain JavaScript, no build step. Every piece of text is added as text, never as HTML, so nothing
// copied from a posting can act as part of the page.

import { setupScreen } from './setup.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';

/** Make an element: h('p', { class: 'quiet' }, 'Hello', child) */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(9).filter((c) => c != null && c !== false));
  return el;
}

const ICONS = {
  today: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
  jobs: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  board: 'M4 5h4.5v14H4zM10 5h4.5v9H10zM16 5h4v6h-4z',
  people:
    'M9 11.5a3 3 0 100-6 3 3 0 000 6zM3.5 19c.4-3.4 2.6-5 5.5-5s5.1 1.6 5.5 5M16.5 10.5a2.4 2.4 0 100-4.8M17 13.5c2 .2 3.3 1.6 3.5 4',
  companies: 'M5 20V5h9v15M14 10h5v10M3 20h18M8 9h3M8 13h3',
  setup: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM9 19.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  search: 'M10.5 16a5.5 5.5 0 100-11 5.5 5.5 0 000 11zM15 15l4.5 4.5',
  resume: 'M7 4h7l4 4v12H7zM10 12h5M10 16h5',
  review: 'M12 3.5l7 3V12c0 4.5-3 7.3-7 8.8-4-1.5-7-4.3-7-8.8V6.5zM9 12l2.3 2.3 4-4.5',
  outreach: 'M4 6h16v11h-9l-4 3.5V17H4z',
  app: 'M5 12.5l4.5 4.5L19 7',
};
function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

// ───────── words and dates ─────────

const STAGES = { new: 'New', to_apply: 'To apply', applied: 'Applied', interviewing: 'Interviewing', offer: 'Offer' };
/** The board starts once a job has a résumé. New ones have their own page. */
const BOARD = Object.fromEntries(Object.entries(STAGES).filter(([key]) => key !== 'new'));
const DONE = { rejected: 'Not selected', passed: 'Passed on', closed: 'Posting closed' };
const CONTACT = { to_contact: 'To contact', contacted: 'Contacted', replied: 'Replied', not_now: 'Not now' };
const PARTS = { search: 'Search', resume: 'Résumé', review: 'Review', outreach: 'Outreach', app: 'Board' };

const today = () => new Date().toLocaleDateString('en-CA');
const dayDiff = (date) => Math.round((new Date(`${date}T12:00`) - new Date(`${today()}T12:00`)) / 86_400_000);
function nearDay(date) {
  const d = dayDiff(date);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d < 0) return `${-d} days late`;
  return new Date(`${date}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
const shortDate = (date) => new Date(`${date}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
function ago(utc) {
  const min = Math.max(0, (Date.now() - new Date(utc.includes('T') ? utc : `${utc.replace(' ', 'T')}Z`)) / 60_000);
  if (min < 2) return 'just now';
  if (min < 60) return `${Math.round(min)} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} hr ago`;
  const days = Math.round(min / 1440);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ───────── talking to the server ─────────

let state = null;
let seen = '';

async function call(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers:
        method === 'GET'
          ? {}
          : { 'content-type': body instanceof Blob ? 'application/octet-stream' : 'application/json' },
      body: method === 'GET' ? undefined : body instanceof Blob ? body : JSON.stringify(body ?? {}),
    });
  } catch {
    throw new Error("Rolebook isn't answering. Check that it's still running.");
  }
  if (res.status === 401) location.replace('/signin.html');
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong.');
  return data;
}

let toastTimer;
function toast(message) {
  $('toast').replaceChildren(h('p', {}, message));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').replaceChildren(), Math.max(5000, message.length * 70));
}

/** Run a change, show what happened, then refresh. */
async function act(task, done) {
  try {
    const result = await task();
    if (done) toast(typeof done === 'function' ? done(result) : done);
    await refresh(true);
    return result;
  } catch (e) {
    toast(e.message);
    return null;
  }
}

/** Don't redraw under someone's hands. */
const busyTyping = () =>
  $('dialog').open ||
  /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) ||
  document.querySelector('[data-changed]');

async function refresh(force = false) {
  const next = await call('state');
  const text = JSON.stringify(next);
  state = next;
  drawWork();
  if ((force && !document.querySelector('[data-changed]')) || (text !== seen && !busyTyping())) {
    seen = text;
    await draw();
  }
}

let timer;
async function poll() {
  clearTimeout(timer);
  try {
    if (!document.hidden) await refresh();
  } catch (e) {
    if (state) toast(e.message);
    else $('main').replaceChildren(h('p', { class: 'bad' }, e.message));
  }
  timer = setTimeout(poll, state?.work.length ? 1500 : 15_000);
}
document.addEventListener('visibilitychange', () => document.hidden || poll());

function drawWork() {
  $('work').replaceChildren(
    ...state.work.map((w) =>
      h(
        'div',
        {},
        h('span', { class: 'spin' }),
        h('p', {}, h('b', {}, w.label), w.step && h('span', { class: 'quiet' }, h('br'), w.step)),
      ),
    ),
  );
}
const working = (key) => state.work.some((w) => w.key === key);

// ───────── shared pieces ─────────

const head = (title, sub, ...actions) =>
  h(
    'div',
    { class: 'head' },
    h('div', {}, h('h1', { tabIndex: -1 }, title), sub && h('p', {}, sub)),
    actions.length > 0 && h('div', { class: 'row' }, actions),
  );
const card = (title, ...body) => h('section', { class: 'card' }, title && h('h2', {}, title), body);
const roleLink = (j) => h('a', { href: `#/role/${j.id}` }, j.title);
/** How well a role fits, from 0 to 100. A dash means it hasn't been ranked. */
const fitScore = (j) =>
  h(
    'span',
    {
      class: 'rank',
      role: 'img',
      'aria-label': j.score == null ? 'Not ranked yet' : `Fit: ${j.score} out of 100`,
      title: j.score == null ? 'Not ranked yet' : `Fit: ${j.score} out of 100`,
    },
    String(j.score ?? '–'),
  );
const about = (j) =>
  h(
    'div',
    {},
    roleLink(j),
    h('p', { class: 'quiet' }, [j.company, meta(j)].filter(Boolean).join(' · ')),
    j.fit && h('p', { class: 'fit' }, j.fit),
  );
const meta = (j) =>
  [j.location, j.work_mode === 'remote' && !/remote/i.test(j.location ?? '') && 'Remote', j.salary]
    .filter(Boolean)
    .join(' · ');
const searchButton = () =>
  h(
    'button',
    {
      disabled: working('search'),
      onclick: () => act(() => call('search', 'POST'), 'Searching the web. It takes a few minutes.').then(poll),
    },
    'Search the web',
  );
const everythingButton = () =>
  h(
    'button',
    {
      class: 'primary',
      disabled: working('company-check') || working('autopilot'),
      onclick: () =>
        act(
          () => call('everything', 'POST'),
          'Finding new jobs, then preparing the best ones. You can leave this page.',
        ).then(poll),
    },
    'Find and prepare jobs',
  );
const checkButton = () =>
  h(
    'button',
    {
      disabled: working('company-check'),
      onclick: () => act(() => call('company-check', 'POST'), 'Checking company job boards.').then(poll),
    },
    'Check companies',
  );

function setupNotice() {
  if (state.problems.length)
    return h(
      'section',
      { class: 'card notice' },
      h('h2', {}, 'Finish setting up'),
      h('p', { class: 'quiet' }, state.problems[0]),
      h('div', { class: 'row field' }, h('a', { class: 'button primary', href: '#/setup' }, 'Go to Setup')),
    );
  if (state.aiProblem)
    return h(
      'section',
      { class: 'card notice' },
      h('h2', {}, "Claude isn't connected yet"),
      h('p', { class: 'quiet' }, state.aiProblem),
      h('div', { class: 'row field' }, h('a', { class: 'button', href: '#/setup' }, 'Show me how')),
    );
  return null;
}

function openDialog(title, fields, button, submit) {
  const error = h('p', { class: 'bad field', role: 'alert' });
  const form = h(
    'form',
    {
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          await submit(Object.fromEntries(new FormData(form)));
          $('dialog').close();
          await refresh(true);
        } catch (err) {
          error.textContent = err.message;
        }
      },
    },
    h('h2', {}, title),
    fields.map(([name, label, props = {}]) =>
      h(
        'div',
        { class: 'field' },
        h('label', { htmlFor: `f-${name}` }, label),
        h(props.long ? 'textarea' : 'input', {
          id: `f-${name}`,
          name,
          required: props.required,
          type: props.long ? undefined : (props.type ?? 'text'),
        }),
      ),
    ),
    error,
    h(
      'div',
      { class: 'row' },
      h('button', { type: 'button', onclick: () => $('dialog').close() }, 'Cancel'),
      h('button', { class: 'primary' }, button),
    ),
  );
  $('dialog').setAttribute('aria-label', title);
  $('dialog').replaceChildren(form);
  $('dialog').showModal();
}
const addRole = () =>
  openDialog(
    'Add a role',
    [
      ['company', 'Company', { required: true }],
      ['title', 'Job title', { required: true }],
      ['url', 'Link to the posting', { type: 'url' }],
      ['location', 'Place'],
      ['posting_text', "Posting text (paste it here if the page can't be read)", { long: true }],
    ],
    'Add role',
    async (body) => {
      const { id } = await call('jobs', 'POST', body);
      location.hash = `#/role/${id}`;
    },
  );

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied. Nothing was sent.');
  } catch {
    toast("Your browser didn't allow copying. Select the text instead.");
  }
}

// ───────── Today ─────────

/** What Rolebook will do without being asked. */
function routine() {
  const { companyCheck: c, autopilot: a, spentToday } = state.schedule;
  if (!c.enabled) return 'The daily check is off. Press "Find and prepare jobs" whenever you like.';
  const check = `Each day at ${c.time}: check ${state.companyCount ? state.companyCount.toLocaleString() : 'the'} companies`;
  if (!a.enabled || !a.rolesPerDay) return `${check} for new roles.`;
  return `${check}, then prepare the best ${a.rolesPerDay === 1 ? 'role' : `${a.rolesPerDay} roles`}. AI use today: $${spentToday.toFixed(2)} of $${a.maxCostPerDayUsd.toFixed(2)}.`;
}

function todayScreen() {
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
  const { weekly } = state.schedule;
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

// ───────── New jobs ─────────

/** Roles shown in a list or column before "Show all". */
const MOST_SHOWN = 30;
const showAll = new Set();
const showAllButton = (key, total) =>
  total > MOST_SHOWN &&
  !showAll.has(key) &&
  h(
    'button',
    {
      class: 'field',
      onclick: () => {
        showAll.add(key);
        draw();
      },
    },
    `Show all ${total}`,
  );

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
function newScreen() {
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

// ───────── Board ─────────

let phoneStage = 'to_apply';
function boardScreen(wanted) {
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

// ───────── one role ─────────

/** The page a role is listed on. */
const home = (j) => (j?.stage === 'new' ? 'new' : 'board');

let openTab = { role: null, tab: null };
async function roleScreen(id) {
  const { job: j, kit, contacts } = await call(`jobs/${id}`);
  const save = (body, message) => act(() => call(`jobs/${id}`, 'PATCH', body), message);
  const building = working(`kit-${id}`);
  const k = kit?.kit;
  const posted = j.posted_at && `Posted ${shortDate(j.posted_at)}`;
  const live = {
    live: ['good', 'Posting is open'],
    closed: ['bad', 'Posting is closed'],
    unverified: ['warn', "Couldn't check the posting"],
  }[j.live_status];

  const tailor = () => {
    openTab = { role: id, tab: 'resume' };
    return act(() => call(`jobs/${id}/kit`, 'POST'), 'Working on your résumé. This takes a minute or two.').then(poll);
  };
  const resumeCard = h(
    'section',
    { class: 'card' },
    h(
      'div',
      { class: 'card-head' },
      h('h2', {}, 'Tailored résumé'),
      h(
        'button',
        { class: k ? '' : 'primary', disabled: building, onclick: tailor },
        building ? 'Working…' : k ? 'Make it again' : 'Tailor my résumé',
      ),
    ),
    kit?.status === 'failed' && h('p', { class: 'warn' }, kit.error),
    !k &&
      kit?.status !== 'failed' &&
      h(
        'p',
        { class: 'quiet' },
        'Rolebook rewords lines you already have to bring out what this job asks for. Every line stays, in your order. A second pass checks each change against your original.',
      ),
    k && [
      k.emphasis && h('p', {}, k.emphasis),
      h(
        'div',
        { class: 'row field' },
        h(
          'a',
          { class: 'button primary', href: `/documents/${id}/resume`, target: '_blank', rel: 'noopener' },
          'Open to print or save as PDF',
        ),
        h('a', { class: 'button', href: `/documents/${id}/resume.docx` }, 'Download Word file'),
      ),
      k.coverLetter &&
        h(
          'div',
          { class: 'row field' },
          h(
            'a',
            { class: 'button', href: `/documents/${id}/letter`, target: '_blank', rel: 'noopener' },
            'Open cover letter',
          ),
          h('a', { class: 'button', href: `/documents/${id}/letter.docx` }, 'Download letter for Word'),
        ),
      h(
        'details',
        { open: k.changes.length > 0 },
        h('summary', {}, `${count(k.changes.length, 'line')} changed`),
        h(
          'ul',
          { class: 'list' },
          k.changes.map((c) =>
            h(
              'li',
              { class: 'diff' },
              h('p', { class: 'quiet' }, h('span', { class: 'small' }, 'Yours'), h('br'), c.before),
              h('p', { class: 'after' }, h('span', { class: 'small quiet' }, 'For this job'), h('br'), c.after),
            ),
          ),
        ),
      ),
      k.putBack.length > 0 &&
        h(
          'details',
          {},
          h(
            'summary',
            {},
            `${count(k.putBack.length, 'line')} kept as you wrote ${k.putBack.length === 1 ? 'it' : 'them'}`,
          ),
          h(
            'ul',
            { class: 'list' },
            k.putBack.map((p) => h('li', { class: 'quiet' }, p.why)),
          ),
        ),
    ],
  );

  const stage = h(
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
  // These save by themselves, so there is no button to forget.
  const saved = h('p', { class: 'quiet small field', role: 'status' }, 'Saves as you type.');
  const typed = () => Object.fromEntries(new FormData(next));
  let typing;
  const saveTyped = async () => {
    clearTimeout(typing);
    if (!next.dataset.changed) return true;
    const sent = typed();
    try {
      await call(`jobs/${id}`, 'PATCH', sent);
      state = await call('state');
    } catch (e) {
      saved.textContent = `Not saved. ${e.message}`;
      return false;
    }
    if (JSON.stringify(sent) === JSON.stringify(typed())) {
      delete next.dataset.changed;
      saved.textContent = 'Saved.';
    }
    return true;
  };
  const next = h(
    'form',
    {
      oninput: () => {
        next.dataset.changed = '1';
        saved.textContent = 'Saving…';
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

  const postingBox = h('textarea', {
    id: 'posting',
    value: j.posting_text ?? '',
    oninput: () => (postingBox.dataset.changed = '1'),
  });
  const editPosting = h(
    'details',
    { open: !j.posting_text },
    h('summary', {}, j.posting_text ? 'Edit the text' : 'Paste the posting'),
    h('label', { htmlFor: 'posting' }, 'Posting text'),
    postingBox,
    h(
      'div',
      { class: 'row field' },
      h(
        'button',
        {
          onclick: () => {
            delete postingBox.dataset.changed;
            save({ posting_text: postingBox.value }, 'Posting saved.');
          },
        },
        'Save posting',
      ),
    ),
  );

  const peopleCard = card(
    'People',
    contacts.length
      ? h(
          'ul',
          { class: 'list' },
          contacts.map((c) => person(c, false)),
        )
      : h(
          'p',
          { class: 'quiet' },
          j.people_looked_at
            ? "Rolebook looked, but couldn't confirm anyone from public search results. Try the links below."
            : 'Find up to three people tied to this role, with a LinkedIn message and an email drafted for each. You send them yourself.',
        ),
    h(
      'div',
      { class: 'row field' },
      h(
        'button',
        {
          disabled: working(`people-${id}`),
          onclick: () =>
            act(() => call(`jobs/${id}/people`, 'POST'), 'Looking for people. This takes a few minutes.').then(poll),
        },
        contacts.length ? 'Look for more' : 'Find people',
      ),
    ),
    h(
      'p',
      { class: 'quiet small field' },
      'Or look on LinkedIn yourself: ',
      linkedIn(`${j.company} ${j.title}`, 'same job'),
      ', ',
      linkedIn(`${j.company} recruiter`, 'recruiters'),
      state.school && [', ', linkedIn(`${j.company} ${state.school}`, 'alumni')],
      '.',
    ),
  );
  const postingCard = card(
    'Posting',
    j.posting_text
      ? h('div', { class: 'posting' }, j.posting_text)
      : h(
          'p',
          { class: 'quiet' },
          "Rolebook doesn't have this posting's text. Open the posting, copy it, and paste it here.",
        ),
    editPosting,
  );

  // One at a time, so nothing hides at the bottom. All three stay on the page, so text you've typed is safe when you switch.
  const panels = {
    resume: ['Résumé', resumeCard],
    people: [contacts.length ? `People (${contacts.length})` : 'People', peopleCard],
    posting: ['Posting', postingCard],
  };
  const nothingMade = !kit && !building;
  if (openTab.role !== id) openTab = { role: id, tab: nothingMade ? 'posting' : 'resume' };
  const tabs = h(
    'div',
    { class: 'tabs', role: 'group', 'aria-label': 'About this job' },
    Object.entries(panels).map(([key, [label]]) =>
      h(
        'button',
        {
          id: `show-${key}`,
          onclick: () => {
            openTab.tab = key;
            showTab();
          },
        },
        label,
      ),
    ),
  );
  const showTab = () =>
    Object.entries(panels).forEach(([key, [, panel]], i) => {
      panel.hidden = key !== openTab.tab;
      tabs.children[i].setAttribute('aria-pressed', String(key === openTab.tab));
    });
  showTab();

  leaving = async () => {
    if (!(await saveTyped())) return confirm("Your next step and notes couldn't be saved. Leave anyway?");
    if (!postingBox.dataset.changed) return true;
    try {
      await call(`jobs/${id}`, 'PATCH', { posting_text: postingBox.value });
      return true;
    } catch {
      return confirm("The posting text couldn't be saved. Leave anyway?");
    }
  };

  return [
    h('a', { class: 'back', href: `#/${home(j)}` }, j.stage === 'new' ? '← New jobs' : '← Board'),
    h(
      'div',
      { class: 'head' },
      h(
        'div',
        {},
        h('h1', { tabIndex: -1 }, j.title),
        h('p', {}, [j.company, meta(j)].filter(Boolean).join(' · ')),
        h(
          'div',
          { class: 'facts small' },
          posted && h('span', {}, posted),
          live && h('span', { class: live[0], title: j.live_note ?? '' }, live[1]),
          j.live_checked_at && h('span', {}, `Checked ${ago(j.live_checked_at)}`),
        ),
      ),
      h(
        'div',
        { class: 'row' },
        j.url &&
          h(
            'button',
            {
              onclick: () =>
                act(
                  () => call(`jobs/${id}/check`, 'POST'),
                  (r) => `${r.reason}.`,
                ),
            },
            "Check it's open",
          ),
        j.url &&
          h(
            'a',
            {
              class: `button${nothingMade ? '' : ' primary'}`,
              href: j.url,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            'Open the posting',
          ),
        nothingMade && h('button', { class: 'primary', onclick: tailor }, 'Tailor my résumé'),
      ),
    ),
    h(
      'div',
      { class: 'split' },
      h(
        'div',
        { class: 'stack' },
        j.fit && card(j.score == null ? 'Why it fits' : `Why it fits: ${j.score} out of 100`, h('p', {}, j.fit)),
        h('div', {}, tabs, resumeCard, peopleCard, postingCard),
      ),
      h(
        'div',
        { class: 'stack side-cards' },
        k?.beforeYouApply.length > 0 &&
          card(
            'Before you apply',
            h('p', { class: 'quiet' }, 'Only you can confirm these.'),
            h(
              'ul',
              { class: 'checks' },
              k.beforeYouApply.map((b) => h('li', {}, h('span', {}, b))),
            ),
          ),
        card(
          null,
          h('label', { htmlFor: 'stage' }, 'Stage'),
          stage,
          h('p', { class: 'quiet small field' }, 'Rolebook never applies for you. Move this to Applied once you have.'),
          next,
        ),
        h(
          'div',
          {},
          h(
            'button',
            {
              class: 'plain',
              onclick: () =>
                confirm(`Delete "${j.title}" and its résumé from Rolebook?`) &&
                ((leaving = null),
                clearTimeout(typing),
                act(() => call(`jobs/${id}`, 'DELETE').then(() => (location.hash = `#/${home(j)}`)), 'Deleted.')),
            },
            'Delete this role',
          ),
        ),
      ),
    ),
  ];
}

// ───────── People ─────────

/** A LinkedIn people search for you to open. Rolebook itself never opens LinkedIn. */
const linkedIn = (words, label) =>
  h(
    'a',
    {
      href: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(words)}`,
      target: '_blank',
      rel: 'noopener noreferrer',
    },
    label,
  );

function person(c, showRole = true) {
  const job = state.jobs.find((j) => j.id === c.job_id);
  return h(
    'li',
    {},
    h(
      'div',
      { class: 'card-head' },
      h(
        'div',
        {},
        h('h3', {}, h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, c.name)),
        h('p', { class: 'quiet' }, [c.title, c.company].filter(Boolean).join(', ')),
      ),
      h(
        'div',
        {},
        h(
          'select',
          {
            id: `status-${c.id}`,
            'aria-label': `Status for ${c.name}`,
            onchange: (e) => {
              const status = e.target.value;
              act(() => call(`contacts/${c.id}`, 'PATCH', { status }), 'Saved.');
            },
          },
          Object.entries(CONTACT).map(([v, l]) => h('option', { value: v, selected: v === c.status }, l)),
        ),
      ),
    ),
    c.why && h('p', {}, c.why),
    showRole && job && h('p', { class: 'small' }, 'For ', h('a', { href: `#/role/${job.id}` }, job.title)),
    c.note && h('p', { class: 'note' }, c.note),
    c.email_draft &&
      h(
        'details',
        {},
        h('summary', {}, 'Email version'),
        c.email_subject && h('p', {}, h('b', {}, `Subject: ${c.email_subject}`)),
        h('p', { class: 'note' }, c.email_draft),
      ),
    h(
      'div',
      { class: 'row' },
      c.note && h('button', { onclick: () => copy(c.note) }, 'Copy LinkedIn message'),
      c.email_draft &&
        h(
          'button',
          { onclick: () => copy(c.email_subject ? `Subject: ${c.email_subject}\n\n${c.email_draft}` : c.email_draft) },
          'Copy email',
        ),
      h(
        'button',
        {
          class: 'plain',
          'aria-label': `Remove ${c.name}`,
          onclick: () =>
            confirm(`Remove ${c.name} from Rolebook?`) && act(() => call(`contacts/${c.id}`, 'DELETE'), 'Removed.'),
        },
        'Remove',
      ),
    ),
  );
}
const peopleScreen = () => [
  head('People', 'Drafts only. Check who they are, change the words, and send them yourself.'),
  state.contacts.length
    ? h(
        'div',
        { class: 'stack' },
        Object.entries(CONTACT)
          .map(([status, label]) => [label, state.contacts.filter((c) => c.status === status)])
          .filter(([, list]) => list.length)
          .map(([label, list]) =>
            card(
              label,
              h(
                'ul',
                { class: 'list' },
                list.map((c) => person(c)),
              ),
            ),
          ),
      )
    : h('section', { class: 'card empty' }, h('p', {}, 'No one here yet. Open a role and press "Find people".')),
];

// ───────── Companies ─────────

const EVERY = { 1: 'Daily', 7: 'Weekly', 30: 'Monthly' };
const addCompany = () =>
  openDialog(
    'Add a company',
    [
      ['name', 'Company', { required: true }],
      ['careers_url', 'Link to the page that lists its jobs', { type: 'url', required: true }],
    ],
    'Add company',
    (body) => call('companies', 'POST', body),
  );
let companyFilter = '';
async function companiesScreen() {
  const { companies } = await call('companies');
  const { companyCheck: c } = state.schedule;
  const MOST = 100;
  const row = (co) =>
    h(
      'tr',
      {},
      h(
        'td',
        {},
        co.careers_url
          ? h('a', { href: co.careers_url, target: '_blank', rel: 'noopener noreferrer' }, co.name)
          : co.name,
      ),
      h(
        'td',
        { class: 'quiet' },
        co.readable
          ? (co.last_result ?? 'Not checked yet')
          : "Rolebook can't read this one's job list, so check it yourself",
      ),
      h('td', { class: 'quiet' }, co.readable ? EVERY[co.every] : ''),
      h(
        'td',
        {},
        h(
          'button',
          {
            class: 'plain',
            'aria-label': `Remove ${co.name}`,
            onclick: () =>
              confirm(`Stop checking ${co.name}?`) && act(() => call(`companies/${co.id}`, 'DELETE'), 'Removed.'),
          },
          'Remove',
        ),
      ),
    );
  const body = h('tbody', {});
  const shown = h('p', { class: 'quiet small shown', role: 'status' });
  const fill = () => {
    const hits = companies.filter((co) => co.name.toLowerCase().includes(companyFilter.toLowerCase()));
    body.replaceChildren(...hits.slice(0, MOST).map(row));
    shown.textContent =
      hits.length > MOST
        ? `Showing ${MOST} of ${hits.length.toLocaleString()}, most matches first.`
        : `${hits.length} ${hits.length === 1 ? 'company' : 'companies'}`;
  };
  fill();
  return [
    head(
      'Companies',
      `Rolebook reads these job lists for free${c.enabled ? `, starting at ${c.time} each day` : ' when you press Check companies'}. Ones that never match are read less often.`,
      h('button', { onclick: addCompany }, 'Add a company'),
      checkButton(),
    ),
    setupNotice(),
    companies.length
      ? h(
          'section',
          { class: 'card' },
          h('label', { htmlFor: 'company-filter' }, 'Find a company'),
          h('input', {
            id: 'company-filter',
            type: 'search',
            value: companyFilter,
            oninput: (e) => {
              companyFilter = e.target.value;
              fill();
            },
          }),
          shown,
          h(
            'table',
            {},
            h(
              'thead',
              {},
              h(
                'tr',
                {},
                ['Company', 'Last result', 'How often', ''].map((t) =>
                  h('th', { scope: 'col' }, t || h('span', { 'aria-label': 'Remove' })),
                ),
              ),
            ),
            body,
          ),
        )
      : h(
          'section',
          { class: 'card empty' },
          h(
            'p',
            {},
            'The starter list is added the first time you press "Check companies". You can add your own too, if their jobs are on Greenhouse, Lever or Ashby.',
          ),
        ),
  ];
}

// ───────── moving around ─────────

const NAV = [
  ['', 'today', 'Today'],
  ['new', 'jobs', 'New jobs'],
  ['board', 'board', 'Board'],
  ['people', 'people', 'People'],
  ['companies', 'companies', 'Companies'],
  ['setup', 'setup', 'Setup'],
];
const route = () => location.hash.replace(/^#\/?/, '').split('/');

/** What the current screen does before another replaces it, such as saving. A false answer means stay. */
let leaving = null;
let staying = false;
let drawing = 0;
async function draw(moved = false) {
  if (!state) return;
  const mine = ++drawing;
  const [page, arg] = route();
  let view;
  try {
    view =
      page === 'new'
        ? newScreen()
        : page === 'board'
          ? boardScreen(arg)
          : page === 'role'
            ? await roleScreen(arg)
            : page === 'people'
              ? peopleScreen()
              : page === 'companies'
                ? await companiesScreen()
                : page === 'setup'
                  ? await setupScreen({
                      h,
                      call,
                      card,
                      head,
                      toast,
                      refresh,
                      count,
                      state,
                      redraw: () => draw(),
                      beforeLeaving: (check) => (leaving = check),
                    })
                  : todayScreen();
  } catch (e) {
    view = [head("That page isn't here", e.message), h('a', { class: 'button', href: '#/board' }, 'Go to the board')];
  }
  if (mine !== drawing) return; // A newer page won while this one was loading.
  const waiting = state.contacts.filter((c) => c.status === 'to_contact').length;
  $('nav').replaceChildren(
    h(
      'ul',
      {},
      NAV.map(([path, name, label]) =>
        h(
          'li',
          {},
          h(
            'a',
            {
              href: `#/${path}`,
              'aria-current':
                page === path || (page === 'role' && path === home(state.jobs.find((j) => j.id === Number(arg))))
                  ? 'page'
                  : null,
            },
            icon(name),
            label,
            name === 'people' &&
              waiting > 0 &&
              h('span', { class: 'count', 'aria-label': `${waiting} to contact` }, String(waiting)),
          ),
        ),
      ),
    ),
  );
  $('demo-note').hidden = !state.demo;
  const y = scrollY;
  const focused = document.activeElement?.id;
  $('main').replaceChildren(...view.flat().filter(Boolean));
  // The cards beside a long list stay in view, if there's room for all of them.
  for (const side of document.querySelectorAll('.side-cards'))
    side.classList.toggle('stays', side.offsetHeight < innerHeight - 40);
  const title = $('main').querySelector('h1');
  document.title = `${title?.textContent ?? 'Rolebook'} | Rolebook`;
  if (moved) {
    scrollTo(0, 0);
    title?.focus({ preventScroll: true });
  } else {
    if (focused) $(focused)?.focus({ preventScroll: true }); // Keep a keyboard user's place.
    scrollTo(0, y);
  }
}
window.addEventListener('hashchange', async (e) => {
  if (staying) return (staying = false);
  if (leaving && !(await leaving())) {
    staying = true;
    return (location.hash = new URL(e.oldURL).hash);
  }
  leaving = null;
  draw(true);
});
window.addEventListener('beforeunload', (e) => document.querySelector('[data-changed]') && e.preventDefault());
poll();
