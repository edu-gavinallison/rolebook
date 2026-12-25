// Setup: whether Claude is connected, and what it has cost by day and by kind of work.
import { h } from '../dom.js';
import { redraw, state } from '../live.js';
import { card } from '../parts.js';
import { button, draft } from './setup-shared.js';

const money = (n) => (n > 0 && n < 0.01 ? 'under $0.01' : `$${n.toFixed(2)}`);
/** A bar filled to a share of its width. The number is always written beside it. */
const bar = (share, kind = '') => {
  const fill = h('i', {});
  fill.style.width = `${Math.min(100, Math.max(0, share * 100))}%`;
  return h('div', { class: `bar ${kind}`, 'aria-hidden': 'true' }, fill);
};

const DOCS = 'https://github.com/edu-gavinallison/rolebook/blob/main/docs/claude-access.md';
const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
/** The key goes in a file, never through this page, so these are steps rather than a box to type in. */
const connectSteps = () => [
  // This is the Setup screen, so the pointer to it is left out.
  h('p', { class: 'warn small' }, `Not connected yet. ${state.aiProblem.replace(/ The Setup screen .*$/, '')}`),
  h('p', { class: 'quiet small' }, 'You can finish the three setup steps without it.'),
  h(
    'ol',
    { class: 'steps' },
    h(
      'li',
      {},
      'Install ',
      link('https://code.claude.com/docs', 'Claude Code'),
      ', the program Rolebook uses to reach Claude.',
    ),
    h(
      'li',
      {},
      'Make an API key in the ',
      link('https://platform.claude.com', 'Claude Console'),
      '. It works like a password, and you pay for what you use.',
    ),
    h(
      'li',
      {},
      'In a terminal, in the Rolebook folder, open the settings file named .env. On a Mac, type ',
      h('code', {}, 'open -e .env'),
      '. On Windows, type ',
      h('code', {}, 'notepad .env'),
      '.',
    ),
    h('li', {}, 'Paste your key right after ', h('code', {}, 'ANTHROPIC_API_KEY='), ' and save.'),
    h('li', {}, 'Stop Rolebook with Ctrl+C, then start it again with ', h('code', {}, 'npm start'), '.'),
  ),
  h('p', { class: 'quiet small' }, link(DOCS, 'Other ways to connect, and what it costs')),
];

function today() {
  const { autopilot, companyCheck, weekly, spentToday } = state.schedule;
  const limit = autopilot.maxCostPerDayUsd;
  const byItself = (companyCheck.enabled && autopilot.enabled) || weekly.enabled;
  const reached = spentToday >= limit;
  return h(
    'div',
    { class: 'field' },
    h(
      'p',
      {},
      h('b', { class: 'big' }, `$${spentToday.toFixed(2)}`),
      h('span', { class: 'quiet' }, byItself ? ` of $${limit.toFixed(2)} today` : ' today'),
    ),
    byItself && bar(limit ? spentToday / limit : 1, reached ? 'full' : ''),
    h(
      'p',
      { class: 'quiet small' },
      !byItself
        ? 'Automatic use is off.'
        : reached
          ? 'Limit reached. Automatic work and "Find and prepare jobs" start again tomorrow. The buttons on a job and "Search the web" still work.'
          : `$${(limit - spentToday).toFixed(2)} left for automatic work and "Find and prepare jobs". The buttons on a job and "Search the web" work past the limit.`,
    ),
  );
}

function lastWeek(days) {
  if (days.filter((d) => d.cost).length < 2) return null;
  const most = Math.max(...days.map((d) => d.cost));
  const column = (d, i) => {
    const fill = h('i', {});
    fill.style.height = `${(d.cost / most) * 100}%`;
    const name = i === 6 ? 'Today' : new Date(`${d.date}T12:00`).toLocaleDateString(undefined, { weekday: 'short' });
    return h(
      'li',
      {},
      h('span', { class: 'value' }, d.cost ? `$${d.cost.toFixed(2)}` : ''),
      h('div', { class: 'column-box', 'aria-hidden': 'true' }, fill),
      h('span', { class: 'quiet' }, name),
    );
  };
  return h('div', { class: 'usage-part' }, h('h3', {}, 'Last 7 days'), h('ol', { class: 'days' }, days.map(column)));
}

function lastMonth(purposes) {
  const total = purposes.reduce((sum, p) => sum + p.cost, 0);
  return h(
    'div',
    { class: 'usage-part' },
    h('div', { class: 'card-head' }, h('h3', {}, 'Last 30 days'), h('b', {}, money(total))),
    purposes.length
      ? h(
          'ul',
          { class: 'purposes' },
          purposes.map((p) =>
            h(
              'li',
              {},
              h('p', {}, h('span', {}, p.label), h('span', {}, money(p.cost))),
              bar(purposes[0].cost ? p.cost / purposes[0].cost : 0),
            ),
          ),
        )
      : h('p', { class: 'quiet small' }, 'Nothing yet. What each step costs will show up here.'),
  );
}

export function claudeCard({ purposes, days }) {
  return card(
    'Claude use',
    state.demo
      ? h('p', { class: 'quiet small' }, 'Made-up numbers. The demo never contacts Claude.')
      : state.aiProblem
        ? connectSteps()
        : h(
            'p',
            { class: 'quiet small' },
            state.claudeAuth === 'api-key'
              ? 'Connected with the API key in your .env file.'
              : 'Connected with your Claude Code account.',
          ),
    today(),
    lastWeek(days),
    lastMonth(purposes),
    h(
      'p',
      { class: 'quiet small' },
      state.claudeAuth === 'api-key' || state.demo
        ? "Rolebook's own count. Your Anthropic bill has the exact amount."
        : 'Shown at API prices. Your plan may cover it.',
    ),
    draft.tab !== 'settings' &&
      h(
        'div',
        { class: 'row field' },
        button('Change the daily limit', () => {
          draft.tab = 'settings';
          redraw();
        }),
      ),
  );
}
