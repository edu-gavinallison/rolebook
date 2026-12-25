// One role: its résumé, people and posting. Each of those cards has its own file beside this one.
import { h } from '../dom.js';
import { act, beforeLeaving, call, poll, working } from '../live.js';
import { card, meta } from '../parts.js';
import { ago, shortDate } from '../words.js';
import { peopleCard } from './role-people.js';
import { postingPanel } from './role-posting.js';
import { nextStep, stageBox } from './role-progress.js';
import { resumeCard } from './role-resume.js';

/** The page a role is listed on. */
export const home = (j) => (j?.stage === 'new' ? 'new' : 'board');

let openTab = { role: null, tab: null };
export async function roleScreen(id) {
  const { job: j, kit, contacts } = await call(`jobs/${id}`);
  const save = (body, message) => act(() => call(`jobs/${id}`, 'PATCH', body), message);
  const building = working(`kit-${id}`);
  const nothingMade = !kit && !building;
  const tailor = () => {
    openTab = { role: id, tab: 'resume' };
    return act(() => call(`jobs/${id}/kit`, 'POST'), 'Working on your résumé. This takes a minute or two.').then(poll);
  };
  const next = nextStep(j);
  const posting = postingPanel(j, save);
  const panels = {
    resume: ['Résumé', resumeCard(id, kit, building, tailor)],
    people: [contacts.length ? `People (${contacts.length})` : 'People', peopleCard(j, contacts)],
    posting: ['Posting', posting.panel],
  };

  beforeLeaving(async () => {
    if (!(await next.save())) return confirm("Your next step and notes couldn't be saved. Leave anyway?");
    const text = posting.unsaved();
    if (text === null) return true;
    try {
      await call(`jobs/${id}`, 'PATCH', { posting_text: text });
      return true;
    } catch {
      return confirm("The posting text couldn't be saved. Leave anyway?");
    }
  });

  return [
    h('a', { class: 'back', href: `#/${home(j)}` }, j.stage === 'new' ? '← New jobs' : '← Board'),
    top(j, nothingMade && tailor),
    h(
      'div',
      { class: 'split' },
      h(
        'div',
        { class: 'stack' },
        j.fit && card(j.score == null ? 'Why it fits' : `Why it fits: ${j.score} out of 100`, h('p', {}, j.fit)),
        h('div', {}, tabs(id, panels, nothingMade)),
      ),
      h(
        'div',
        { class: 'stack side-cards' },
        kit?.kit?.beforeYouApply.length > 0 &&
          card(
            'Before you apply',
            h('p', { class: 'quiet' }, 'Only you can confirm these.'),
            h(
              'ul',
              { class: 'checks' },
              kit.kit.beforeYouApply.map((b) => h('li', {}, h('span', {}, b))),
            ),
          ),
        card(
          null,
          h('label', { htmlFor: 'stage' }, 'Stage'),
          stageBox(j, save),
          h('p', { class: 'quiet small field' }, 'Rolebook never applies for you. Move this to Applied once you have.'),
          next.form,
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
                (beforeLeaving(null),
                next.forget(),
                act(() => call(`jobs/${id}`, 'DELETE').then(() => (location.hash = `#/${home(j)}`)), 'Deleted.')),
            },
            'Delete this role',
          ),
        ),
      ),
    ),
  ];
}

/** The title, the facts under it and the main buttons. `tailor` is given while no résumé has been made. */
function top(j, tailor) {
  const posted = j.posted_at && `Posted ${shortDate(j.posted_at)}`;
  const live = {
    live: ['good', 'Posting is open'],
    closed: ['bad', 'Posting is closed'],
    unverified: ['warn', "Couldn't check the posting"],
  }[j.live_status];

  return h(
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
                () => call(`jobs/${j.id}/check`, 'POST'),
                (r) => `${r.reason}.`,
              ),
          },
          "Check it's open",
        ),
      j.url &&
        h(
          'a',
          {
            class: `button${tailor ? '' : ' primary'}`,
            href: j.url,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          'Open the posting',
        ),
      tailor && h('button', { class: 'primary', onclick: tailor }, 'Tailor my résumé'),
    ),
  );
}

/** One panel at a time, so nothing hides at the bottom. All three stay on the page, so text you've typed is safe when you switch. */
function tabs(id, panels, nothingMade) {
  if (openTab.role !== id) openTab = { role: id, tab: nothingMade ? 'posting' : 'resume' };
  const buttons = h(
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
      buttons.children[i].setAttribute('aria-pressed', String(key === openTab.tab));
    });
  showTab();
  return [buttons, Object.values(panels).map(([, panel]) => panel)];
}
