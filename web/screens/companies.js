// The employers whose job lists Rolebook reads.
import { h } from '../dom.js';
import { act, call, state } from '../live.js';
import { checkButton, head, openDialog, setupNotice } from '../parts.js';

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
export async function companiesScreen() {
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
