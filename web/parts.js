// Pieces that several screens share.
import { $, h } from './dom.js';
import { act, call, poll, redraw, refresh, state, toast, working } from './live.js';

export const head = (title, sub, ...actions) =>
  h(
    'div',
    { class: 'head' },
    h('div', {}, h('h1', { tabIndex: -1 }, title), sub && h('p', {}, sub)),
    actions.length > 0 && h('div', { class: 'row' }, actions),
  );
export const card = (title, ...body) => h('section', { class: 'card' }, title && h('h2', {}, title), body);
export const roleLink = (j) => h('a', { href: `#/role/${j.id}` }, j.title);
/** How well a role fits, from 0 to 100. A dash means it hasn't been ranked. */
export const fitScore = (j) =>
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
export const about = (j) =>
  h(
    'div',
    {},
    roleLink(j),
    h('p', { class: 'quiet' }, [j.company, meta(j)].filter(Boolean).join(' · ')),
    j.fit && h('p', { class: 'fit' }, j.fit),
  );
export const meta = (j) =>
  [j.location, j.work_mode === 'remote' && !/remote/i.test(j.location ?? '') && 'Remote', j.salary]
    .filter(Boolean)
    .join(' · ');
export const searchButton = () =>
  h(
    'button',
    {
      disabled: working('search'),
      onclick: () => act(() => call('search', 'POST'), 'Searching the web. It takes a few minutes.').then(poll),
    },
    'Search the web',
  );
export const everythingButton = () =>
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
export const checkButton = () =>
  h(
    'button',
    {
      disabled: working('company-check'),
      onclick: () => act(() => call('company-check', 'POST'), 'Checking company job boards.').then(poll),
    },
    'Check companies',
  );

export function setupNotice() {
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

export function openDialog(title, fields, button, submit) {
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
    fields.map(([name, label, props = /** @type {Record<string, any>} */ ({})]) =>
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
export const addRole = () =>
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

export async function copy(text) {
  let done = false;
  try {
    await navigator.clipboard.writeText(text);
    done = true;
  } catch {
    done = copyTheOldWay(text);
  }
  toast(done ? 'Copied. Nothing was sent.' : "Your browser didn't allow copying. Select the text instead.");
}
/** Browsers keep the clipboard for https pages and this computer, so a phone on your network needs the older way. */
function copyTheOldWay(text) {
  const from = document.activeElement;
  const box = h('textarea', { value: text, readOnly: true, 'aria-hidden': 'true', class: 'off-screen' });
  document.body.append(box);
  box.select();
  try {
    return document.execCommand('copy');
  } finally {
    box.remove();
    if (from instanceof HTMLElement) from.focus();
  }
}

/** Roles shown in a list or column before "Show all". */
export const MOST_SHOWN = 30;
export const showAll = new Set();
export const showAllButton = (key, total) =>
  total > MOST_SHOWN &&
  !showAll.has(key) &&
  h(
    'button',
    {
      class: 'field',
      onclick: () => {
        showAll.add(key);
        redraw();
      },
    },
    `Show all ${total}`,
  );
