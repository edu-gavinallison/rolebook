// One role: its résumé, people and posting.
import { h } from '../dom.js';
import { act, beforeLeaving, call, poll, reload, state, working } from '../live.js';
import { card, meta } from '../parts.js';
import { ago, count, DONE, shortDate, STAGES } from '../words.js';
import { linkedIn, person } from './people.js';

/** The page a role is listed on. */
export const home = (j) => (j?.stage === 'new' ? 'new' : 'board');

let openTab = { role: null, tab: null };
export async function roleScreen(id) {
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
      kit.outdated &&
        h(
          'p',
          { class: 'warn' },
          'Your résumé has changed since this was made. Press "Make it again" to use the new version.',
        ),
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
            k.putBack.map((p) => h('li', {}, p.line && h('p', {}, p.line), h('p', { class: 'quiet small' }, p.why))),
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
        await call(`jobs/${id}`, 'PATCH', { ...pick(sent), was: pick(known) });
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

  const sameCompany = state.contacts.filter((c) => c.company === j.company).length;
  const peopleCard = card(
    'People',
    j.people_problem &&
      !working(`people-${id}`) &&
      h('p', { class: 'warn' }, `Finding people didn't work. ${j.people_problem}`),
    contacts.length
      ? h(
          'ul',
          { class: 'list' },
          contacts.map((c) => person(c, false)),
        )
      : h(
          'p',
          { class: 'quiet' },
          sameCompany
            ? [
                j.people_looked_at ? 'Rolebook looked, and found no one new. ' : '',
                `You already have ${count(sameCompany, 'person', 'people')} at ${j.company} from another role. `,
                h('a', { href: '#/people' }, 'See People'),
              ]
            : j.people_looked_at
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

  beforeLeaving(async () => {
    if (!(await saveTyped())) return confirm("Your next step and notes couldn't be saved. Leave anyway?");
    if (!postingBox.dataset.changed) return true;
    try {
      await call(`jobs/${id}`, 'PATCH', { posting_text: postingBox.value });
      return true;
    } catch {
      return confirm("The posting text couldn't be saved. Leave anyway?");
    }
  });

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
                (beforeLeaving(null),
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
