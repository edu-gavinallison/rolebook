// People at each employer, with the messages drafted for them.
import { h } from '../dom.js';
import { act, call, state } from '../live.js';
import { card, copy, head } from '../parts.js';
import { CONTACT } from '../words.js';

/** A LinkedIn people search for you to open. Rolebook itself never opens LinkedIn. */
export const linkedIn = (words, label) =>
  h(
    'a',
    {
      href: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(words)}`,
      target: '_blank',
      rel: 'noopener noreferrer',
    },
    label,
  );

export function person(c, showRole = true) {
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
export const peopleScreen = () => [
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
