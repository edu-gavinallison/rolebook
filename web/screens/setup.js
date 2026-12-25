// The Setup screen: drop in a résumé, fill in settings, answer a few questions. What you save goes into the files in
// profile/. Each step, and the card about Claude, has its own file beside this one.
import { h } from '../dom.js';
import { beforeLeaving, call, redraw, state } from '../live.js';
import { card, head } from '../parts.js';
import { aboutStep } from './setup-about.js';
import { claudeCard } from './setup-claude-use.js';
import { resumeStep } from './setup-resume.js';
import { settingsStep } from './setup-settings.js';
import { draft, forget, startSetup, unsaved } from './setup-shared.js';

const TABS = { resume: 'Résumé', settings: 'Settings', about: 'About you' };
const STEPS = { resume: resumeStep, settings: settingsStep, about: aboutStep };

export async function setupScreen() {
  const data = await call('setup');
  const done = {
    resume: data.files.resume.status === 'yours',
    settings: data.files.settings.status === 'yours' && data.form.values.name && data.form.values.search.roles.length,
    about: data.files.about.status === 'yours',
  };
  draft.tab ??= Object.keys(TABS).find((t) => !done[t]) ?? 'resume';
  beforeLeaving(() => !unsaved() || (confirm('Leave without saving your changes?') && (forget(), true)));

  return [
    head(
      'Setup',
      state.demo
        ? 'Try anything here. The demo forgets your changes when it restarts.'
        : 'Three short steps. Everything is saved in your profile folder on this computer.',
    ),
    h(
      'div',
      { class: draft.tab === 'resume' && draft.resume?.step === 'check' ? 'stack' : 'split' },
      h(
        'section',
        { class: 'card' },
        h(
          'div',
          { class: 'tabs', role: 'group', 'aria-label': 'Setup steps' },
          Object.entries(TABS).map(([t, label]) =>
            h(
              'button',
              {
                id: `tab-${t}`,
                'aria-pressed': String(t === draft.tab),
                onclick: () => {
                  draft.tab = t;
                  redraw();
                },
              },
              label,
              h('span', { class: `small ${done[t] ? 'good' : 'warn'}` }, done[t] ? 'Done' : 'To do'),
            ),
          ),
        ),
        STEPS[draft.tab](startSetup(data, done)),
      ),
      h(
        'div',
        { class: 'stack' },
        card(
          state.problems.length ? 'Still to do' : "You're set up",
          state.problems.length
            ? h(
                'ul',
                { class: 'checks' },
                state.problems.map((p) => h('li', {}, h('span', {}, p))),
              )
            : h(
                'p',
                { class: 'quiet' },
                'Press "Find and prepare jobs" on Today to start. After that, Rolebook does it each morning.',
              ),
        ),
        claudeCard(data.usage),
        card(
          'Your data',
          h('p', { class: 'quiet' }, 'Everything is stored on this computer, in the data and profile folders.'),
          h('div', { class: 'row field' }, h('a', { class: 'button', href: '/api/export' }, 'Download my board')),
        ),
      ),
    ),
  ];
}
