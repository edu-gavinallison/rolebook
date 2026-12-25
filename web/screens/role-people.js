// A role's people card: who was found, and links to look for more.
import { h } from '../dom.js';
import { act, call, poll, state, working } from '../live.js';
import { card } from '../parts.js';
import { count } from '../words.js';
import { linkedIn, person } from './people.js';

export function peopleCard(j, contacts) {
  const looking = working(`people-${j.id}`);
  return card(
    'People',
    j.people_problem && !looking && h('p', { class: 'warn' }, `Finding people didn't work. ${j.people_problem}`),
    contacts.length
      ? h(
          'ul',
          { class: 'list' },
          contacts.map((c) => person(c, false)),
        )
      : h('p', { class: 'quiet' }, whyNobody(j)),
    h(
      'div',
      { class: 'row field' },
      h(
        'button',
        {
          disabled: looking,
          onclick: () =>
            act(() => call(`jobs/${j.id}/people`, 'POST'), 'Looking for people. This takes a few minutes.').then(poll),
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
}

function whyNobody(j) {
  const sameCompany = state.contacts.filter((c) => c.company === j.company).length;
  if (sameCompany)
    return [
      j.people_looked_at ? 'Rolebook looked, and found no one new. ' : '',
      `You already have ${count(sameCompany, 'person', 'people')} at ${j.company} from another role. `,
      h('a', { href: '#/people' }, 'See People'),
    ];
  return j.people_looked_at
    ? "Rolebook looked, but couldn't confirm anyone from public search results. Try the links below."
    : 'Find up to three people tied to this role, with a LinkedIn message and an email drafted for each. You send them yourself.';
}
