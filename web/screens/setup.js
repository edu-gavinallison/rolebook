// The Setup screen: drop in a résumé, fill in settings, answer a few questions. What you save goes into the files in profile/.
import { h } from '../dom.js';
import { beforeLeaving, call, redraw, refresh, state, toast } from '../live.js';
import { card, head } from '../parts.js';
import { count } from '../words.js';

const TABS = { resume: 'Résumé', settings: 'Settings', about: 'About you' };
let tab = null;
/** Unsaved work. It outlives a redraw, so nothing typed is lost. */
let resume = null; // { step: 'read' | 'check', original, markdown, problem, changed, leftOut }
let about = null; // { step: 'ask' | 'draft', answers, text }
let raw = {}; // file → text being edited by hand
let changes = {}; // settings path → new value

const unsaved = () => Boolean(resume || about || Object.keys(raw).length || Object.keys(changes).length);
const forget = () => {
  resume = about = null;
  raw = {};
  changes = {};
};

export async function setupScreen() {
  const data = await call('setup');
  const done = {
    resume: data.files.resume.status === 'yours',
    settings: data.files.settings.status === 'yours' && data.form.values.name && data.form.values.search.roles.length,
    about: data.files.about.status === 'yours',
  };
  tab ??= Object.keys(TABS).find((t) => !done[t]) ?? 'resume';
  beforeLeaving(() => !unsaved() || (confirm('Leave without saving your changes?') && (forget(), true)));

  const error = h('p', { class: 'bad field', role: 'alert' });
  const quiet = (text) => h('p', { class: 'quiet small' }, text);
  const button = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, label);
  /** Run a step, with its button switched off meanwhile, and show any problem beside it. */
  const step = (label, run, props = {}) => {
    const b = button(
      label,
      async () => {
        error.textContent = '';
        b.disabled = true;
        try {
          await run(b);
        } catch (e) {
          error.textContent = e.message;
        }
        b.disabled = false;
      },
      props,
    );
    return b;
  };
  const saved = async (what) => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.querySelectorAll('[data-changed]').forEach((el) => el.removeAttribute('data-changed'));
    toast(what);
    await refresh(true);
  };
  const labelled = (id, label, control, hint) =>
    h('div', { class: 'field' }, h('label', { htmlFor: id }, label), hint && quiet(hint), control);

  /** Edit a file as text, for people who like that. */
  const byHand = (file, name, open) => {
    const box = h('textarea', {
      id: `file-${file}`,
      class: 'code',
      'aria-label': name,
      value: raw[file] ?? data.files[file].text,
      spellcheck: file !== 'settings',
      oninput: () => {
        raw[file] = box.value;
        box.dataset.changed = '1';
      },
    });
    if (raw[file] != null) box.dataset.changed = '1';
    return h(
      'details',
      { class: 'field', open: open || raw[file] != null },
      h('summary', {}, file === 'settings' ? 'Edit the whole file' : `Edit ${name} as text`),
      file === 'settings' &&
        quiet('Every option, with a note beside each one. docs/configuration.md explains them all.'),
      box,
      h(
        'div',
        { class: 'row field' },
        step('Save this text', async () => {
          await call(`files/${file}`, 'PUT', { text: box.value });
          delete raw[file];
          await saved('Saved.');
        }),
      ),
    );
  };

  // ───────── résumé ─────────

  const useText = (original) => {
    resume = { step: 'read', original };
    redraw();
  };
  async function readFile(file) {
    if (!file) return;
    if (file.size > 5_000_000) throw new Error('That file is larger than 5 MB. Copy the text and paste it instead.');
    useText((await call('resume-file', 'POST', file)).text);
  }
  function addResume() {
    const input = h('input', {
      type: 'file',
      id: 'resume-file',
      accept: '.pdf,.docx,.txt,.md',
      class: 'file',
      onchange: () => take(input.files[0]),
    });
    const take = async (file) => {
      error.textContent = '';
      try {
        await readFile(file);
      } catch (e) {
        error.textContent = e.message;
      }
      input.value = '';
    };
    const zone = h(
      'div',
      {
        class: 'drop',
        ondragover: (e) => {
          e.preventDefault();
          zone.classList.add('over');
        },
        ondragleave: () => zone.classList.remove('over'),
        ondrop: (e) => {
          e.preventDefault();
          zone.classList.remove('over');
          take(e.dataTransfer.files[0]);
        },
      },
      input,
      h('label', { htmlFor: 'resume-file', class: 'button primary' }, 'Choose a file'),
      h('p', {}, 'or drop your résumé here'),
      quiet("PDF, Word (.docx) or text, up to 5 MB. It's read on this computer, and the file isn't kept."),
    );
    const pasted = h('textarea', { id: 'pasted', 'aria-label': 'Résumé text' });
    return [
      done.resume &&
        quiet(
          'You have a résumé saved. Adding another replaces it once you save. The old one is kept as resume.backup.md.',
        ),
      h('div', { class: 'field' }, zone),
      data.sample &&
        h(
          'div',
          { class: 'row field' },
          button("Try it with Alex's résumé", () => useText(data.sample)),
        ),
      h(
        'details',
        { class: 'field' },
        h('summary', {}, 'Paste the text instead'),
        pasted,
        h(
          'div',
          { class: 'row field' },
          step('Use this text', async () => {
            if (!pasted.value.trim()) throw new Error('Paste your résumé first.');
            useText(pasted.value);
          }),
        ),
      ),
      error,
      done.resume && byHand('resume', 'resume.md', true),
    ];
  }
  function readResume() {
    const box = h('textarea', {
      id: 'original',
      class: 'code',
      value: resume.original,
      'data-changed': '1',
      oninput: () => (resume.original = box.value),
    });
    const lost = (resume.original.match(/\ufffd/g) ?? []).length;
    const sort = (how) => async (b) => {
      const label = b.textContent;
      if (how === 'claude') b.textContent = 'Working. This takes up to a minute…';
      try {
        const answer = await call('resume-layout', 'POST', { text: box.value, with: how });
        resume = { step: 'check', ...answer };
      } finally {
        b.textContent = label;
      }
      redraw();
    };
    const noClaude = state.aiProblem;
    return [
      labelled(
        'original',
        'What Rolebook read',
        box,
        'Fix anything that came out wrong. The next step sorts this text into sections.',
      ),
      lost > 0 &&
        h(
          'p',
          { class: 'warn field' },
          `${count(lost, 'letter')} couldn't be read and ${lost === 1 ? 'shows' : 'show'} as \ufffd. Type the right ${lost === 1 ? 'one' : 'ones'} in.`,
        ),
      h(
        'div',
        { class: 'choices field' },
        h(
          'div',
          {},
          step('Sort it with Claude', sort('claude'), {
            class: noClaude ? '' : 'primary',
            disabled: Boolean(noClaude),
          }),
          quiet(
            state.demo
              ? 'The demo answers by itself and sends nothing.'
              : noClaude
                ? 'Not connected yet. See "Claude use" on this page.'
                : 'Best result. Sends this text to Claude, contact details included. Costs about $0.04.',
          ),
        ),
        h(
          'div',
          {},
          step('Sort it without AI', sort('rules'), { class: noClaude ? 'primary' : '' }),
          quiet('Free, and nothing leaves this computer. Expect to fix a few lines.'),
        ),
      ),
      error,
      h(
        'div',
        { class: 'row field' },
        button(
          'Start over',
          () => {
            resume = null;
            redraw();
          },
          { class: 'plain' },
        ),
      ),
    ];
  }
  function checkResume() {
    const notes = h('div', { class: 'field', role: 'status' });
    const lines = (title, items) =>
      items.length > 0 &&
      h(
        'div',
        { class: 'field' },
        h('h3', {}, title),
        h(
          'ul',
          { class: 'checks' },
          items.map((x) => h('li', {}, h('span', {}, x))),
        ),
      );
    const showNotes = () =>
      notes.replaceChildren(
        ...[
          resume.problem
            ? h('p', { class: 'bad' }, resume.problem)
            : resume.changed.length || resume.leftOut.length
              ? h('p', { class: 'warn' }, 'Look at these before you save.')
              : h(
                  'p',
                  { class: 'good' },
                  'Every word matches your original, and nothing is missing. Check that each line is under the right job.',
                ),
          lines('Not word for word in your original', resume.changed),
          lines('In your original, but not in the new version', resume.leftOut),
        ].filter(Boolean),
      );
    let timer;
    const box = h('textarea', {
      id: 'sorted',
      class: 'code',
      value: resume.markdown,
      'data-changed': '1',
      oninput: () => {
        resume.markdown = box.value;
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const asked = box.value;
          const answer = await call('resume-check', 'POST', { markdown: asked, original: resume?.original }).catch(
            () => null,
          );
          if (answer && resume && resume.markdown === asked) {
            Object.assign(resume, answer);
            showNotes();
          }
        }, 400);
      },
    });
    showNotes();
    return [
      h('p', {}, 'Compare the two, and change anything you like in the sorted one. Nothing is saved yet.'),
      notes,
      h(
        'div',
        { class: 'compare field' },
        h(
          'div',
          {},
          h('label', { htmlFor: 'before' }, 'Your original'),
          h('textarea', { id: 'before', class: 'code', readOnly: true, value: resume.original }),
        ),
        h('div', {}, h('label', { htmlFor: 'sorted' }, 'Sorted for Rolebook'), box),
      ),
      quiet('# is your name, ## a section, ### a job or school with | between its parts, and - a bullet.'),
      error,
      h(
        'div',
        { class: 'row field' },
        step(
          'Save as my résumé',
          async () => {
            await call('files/resume', 'PUT', { text: box.value });
            resume = null;
            if (!done.settings) tab = 'settings';
            await saved('Résumé saved.');
          },
          { class: 'primary' },
        ),
        button('Back', () => {
          resume = { step: 'read', original: resume.original };
          redraw();
        }),
        button(
          'Start over',
          () => {
            resume = null;
            redraw();
          },
          { class: 'plain' },
        ),
      ),
    ];
  }

  // ───────── settings ─────────

  function settingsForm() {
    const at = (o, path) => path.split('.').reduce((v, k) => v[k], o);
    const now = (path) => (path in changes ? changes[path] : at(data.form.values, path));
    const form = h('form', { onsubmit: (e) => e.preventDefault() });
    const set = (path, value) => {
      if (JSON.stringify(value) === JSON.stringify(at(data.form.values, path))) delete changes[path];
      else changes[path] = value;
      if (Object.keys(changes).length) form.dataset.changed = '1';
      else delete form.dataset.changed;
    };
    const id = (path) => `set-${path.replaceAll('.', '-')}`;
    const example = (path) => {
      const v = at(data.form.example, path);
      return Array.isArray(v) ? v.slice(0, 4).join('\n') : v;
    };
    const text = (path, label, hint, props = {}) =>
      labelled(
        id(path),
        label,
        h('input', {
          id: id(path),
          value: now(path),
          placeholder: example(path) ? `Such as ${example(path)}` : '',
          oninput: (e) => set(path, e.target.value.trim()),
          ...props,
        }),
        hint,
      );
    const lines = (path, label, hint) =>
      labelled(
        id(path),
        label,
        h('textarea', {
          id: id(path),
          value: now(path).join('\n'),
          placeholder: example(path) ? `Such as:\n${example(path)}` : '',
          oninput: (e) =>
            set(
              path,
              e.target.value
                .split('\n')
                .map((x) => x.trim())
                .filter(Boolean),
            ),
        }),
        hint,
      );
    const number = (path, label, hint, props) =>
      labelled(
        id(path),
        label,
        h('input', {
          id: id(path),
          type: 'number',
          value: now(path),
          oninput: (e) => set(path, e.target.value === '' ? null : Number(e.target.value)),
          ...props,
        }),
        hint,
      );
    const tick = (path, label, hint) =>
      h(
        'div',
        { class: 'field tick' },
        h('input', {
          id: id(path),
          type: 'checkbox',
          checked: now(path),
          onchange: (e) => set(path, e.target.checked),
        }),
        h('div', {}, h('label', { htmlFor: id(path) }, label), hint && quiet(hint)),
      );
    const pick = (path, label, options) =>
      labelled(
        id(path),
        label,
        h(
          'select',
          { id: id(path), onchange: (e) => set(path, e.target.value) },
          options.map(([v, l]) => h('option', { value: v, selected: v === now(path) }, l)),
        ),
      );
    const group = (title, ...body) => h('fieldset', {}, h('legend', {}, title), body);
    form.append(
      group(
        'You',
        h(
          'div',
          { class: 'pair' },
          text('name', 'Name'),
          text('outreach.school', 'School (to find alumni)', null, { placeholder: 'Optional' }),
        ),
      ),
      group(
        'Jobs you want',
        lines(
          'search.roles',
          'Job titles, one per line',
          'List 5 to 15. More titles find more jobs, because employers use many names for the same work.',
        ),
        lines('search.locations', 'Places, one per line', 'A city and state, a state, a country, or "Remote (US)".'),
        h(
          'div',
          { class: 'pair' },
          lines('search.industries', 'Industries, one per line', 'Leave empty for any.'),
          lines('search.avoid', 'What to avoid, one per line'),
        ),
        text('search.notes', 'Anything else about the job'),
      ),
      group(
        'Level',
        tick(
          'filter.earlyCareer',
          'Early-career jobs only',
          "Leaves out internships, and senior titles you didn't list yourself.",
        ),
        number('filter.maxYears', 'Most years of experience a job may ask for', null, { min: 0, max: 20 }),
      ),
      group(
        'Each day',
        h(
          'div',
          { class: 'pair' },
          h(
            'div',
            {},
            tick('companyCheck.enabled', 'Look for new jobs every day', 'Free. Rolebook has to be running.'),
          ),
          text('companyCheck.time', 'Start at', null, { type: 'time', placeholder: '' }),
        ),
        tick(
          'autopilot.enabled',
          'Prepare the best ones by itself',
          'Uses Claude, which you pay for. It never applies and never sends anything.',
        ),
        h(
          'div',
          { class: 'pair' },
          number('autopilot.rolesPerDay', 'Jobs to prepare a day', null, { min: 0, max: 20 }),
          number('autopilot.maxCostPerDayUsd', 'Stop for the day at, in US dollars', null, {
            min: 0,
            max: 100,
            step: 0.5,
          }),
        ),
        tick('autopilot.findPeople', 'Find people and draft messages for those jobs'),
        tick('search.weekly.enabled', 'Search the wider web once a week', 'Uses Claude, about $0.20 each time.'),
      ),
      group(
        'Your applications',
        lines(
          'alreadySettled',
          "Things you've already decided, one per line",
          'These stay off the "Before you apply" list, such as being happy to work on site.',
        ),
        lines('resume.neverSay', 'Words that must never appear in your résumé, one per line'),
        h(
          'div',
          { class: 'pair' },
          pick('resume.coverLetter', 'Cover letter', [
            ['when-asked', 'When a posting asks'],
            ['always', 'Always'],
            ['never', 'Never'],
          ]),
          pick('resume.pageSize', 'Paper size', [
            ['letter', 'US Letter'],
            ['a4', 'A4'],
          ]),
        ),
      ),
      error,
      h(
        'div',
        { class: 'row field' },
        step(
          'Save settings',
          async () => {
            try {
              await call('settings', 'PATCH', changes);
            } catch (e) {
              // The server names a setting by its place in the file. Here, use the words beside the box.
              throw new Error(
                e.message.replace(/"([\w.]+)"/g, (all, path) => {
                  const label = form.querySelector(`label[for="${id(path)}"]`);
                  return label ? `"${label.textContent}"` : all;
                }),
              );
            }
            changes = {};
            const { values } = (await call('setup')).form;
            const missing = [!values.name && 'your name', !values.search.roles.length && 'a job title'].filter(Boolean);
            if (!missing.length && !done.about) tab = 'about';
            await saved(
              missing.length ? `Saved. Add ${missing.join(' and ')} to finish this step.` : 'Settings saved.',
            );
          },
          { class: 'primary' },
        ),
      ),
    );
    if (Object.keys(changes).length) form.dataset.changed = '1';
    return [
      data.form.problems.length > 0 && h('p', { class: 'bad field' }, data.form.problems.join(' ')),
      form,
      byHand('settings', 'settings.jsonc'),
    ];
  }

  // ───────── about you ─────────

  function aboutYou() {
    if (!about && done.about)
      return [
        quiet('Used to judge how well a job fits, and to help with your résumé and messages.'),
        byHand('about', 'about.md', true),
        error,
        h(
          'div',
          { class: 'row field' },
          button('Answer the questions instead', () => {
            about = { step: 'ask', answers: {} };
            redraw();
          }),
        ),
      ];
    if (about?.step === 'draft') {
      const box = h('textarea', {
        id: 'about-draft',
        class: 'code short',
        value: about.text,
        'data-changed': '1',
        oninput: () => (about.text = box.value),
      });
      return [
        labelled(
          'about-draft',
          'Your draft',
          box,
          'These are your own words under headings. Change anything you like.',
        ),
        error,
        h(
          'div',
          { class: 'row field' },
          step(
            'Save',
            async () => {
              await call('files/about', 'PUT', { text: box.value });
              about = null;
              await saved('Saved.');
            },
            { class: 'primary' },
          ),
          button('Back to the questions', () => {
            about = { step: 'ask', answers: about.answers };
            redraw();
          }),
        ),
      ];
    }
    const answers = about?.answers ?? {};
    const box = h(
      'div',
      {},
      data.questions.map((q) =>
        labelled(
          `q-${q.id}`,
          q.ask,
          h('textarea', {
            id: `q-${q.id}`,
            class: 'answer',
            value: answers[q.id] ?? '',
            placeholder: `Such as: ${q.hint}`,
            oninput: (e) => {
              answers[q.id] = e.target.value;
              about = Object.values(answers).some((x) => x.trim()) ? { step: 'ask', answers } : null;
              if (about) box.dataset.changed = '1';
              else delete box.dataset.changed;
            },
          }),
        ),
      ),
    );
    if (about) box.dataset.changed = '1';
    return [
      h('p', {}, 'Answer what you can, in your own words. Short is fine, and you can skip any.'),
      quiet(
        'Your answers become the page Claude reads about you. Leave out ID numbers, passwords and your home address.',
      ),
      box,
      error,
      h(
        'div',
        { class: 'row field' },
        step(
          'Make my draft',
          async () => {
            const { text } = await call('about-draft', 'POST', answers);
            about = { step: 'draft', answers, text };
            redraw();
          },
          { class: 'primary' },
        ),
        button('Write it myself', () => {
          about = {
            step: 'draft',
            answers,
            text: '# About me\n\n- \n\n## What I want\n\n- \n\n## Watch out for\n\n- \n',
          };
          redraw();
        }),
        done.about &&
          button(
            'Cancel',
            () => {
              about = null;
              redraw();
            },
            { class: 'plain' },
          ),
      ),
    ];
  }

  // ───────── what Claude costs ─────────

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

  function claudeCard() {
    const { purposes, days } = data.usage;
    const { autopilot, companyCheck, weekly, spentToday } = state.schedule;
    const limit = autopilot.maxCostPerDayUsd;
    const byItself = (companyCheck.enabled && autopilot.enabled) || weekly.enabled;
    const reached = spentToday >= limit;
    const most = Math.max(...days.map((d) => d.cost));
    const total = purposes.reduce((sum, p) => sum + p.cost, 0);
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
      h(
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
      ),
      days.filter((d) => d.cost).length > 1 &&
        h('div', { class: 'usage-part' }, h('h3', {}, 'Last 7 days'), h('ol', { class: 'days' }, days.map(column))),
      h(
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
      ),
      h(
        'p',
        { class: 'quiet small' },
        state.claudeAuth === 'api-key' || state.demo
          ? "Rolebook's own count. Your Anthropic bill has the exact amount."
          : 'Shown at API prices. Your plan may cover it.',
      ),
      tab !== 'settings' &&
        h(
          'div',
          { class: 'row field' },
          button('Change the daily limit', () => {
            tab = 'settings';
            redraw();
          }),
        ),
    );
  }

  // ───────── the page ─────────

  const body =
    tab === 'resume'
      ? !resume
        ? addResume()
        : resume.step === 'read'
          ? readResume()
          : checkResume()
      : tab === 'settings'
        ? settingsForm()
        : aboutYou();
  return [
    head(
      'Setup',
      state.demo
        ? 'Try anything here. The demo forgets your changes when it restarts.'
        : 'Three short steps. Everything is saved in your profile folder on this computer.',
    ),
    h(
      'div',
      { class: tab === 'resume' && resume?.step === 'check' ? 'stack' : 'split' },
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
                'aria-pressed': String(t === tab),
                onclick: () => {
                  tab = t;
                  redraw();
                },
              },
              label,
              h('span', { class: `small ${done[t] ? 'good' : 'warn'}` }, done[t] ? 'Done' : 'To do'),
            ),
          ),
        ),
        body,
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
        claudeCard(),
        card(
          'Your data',
          h('p', { class: 'quiet' }, 'Everything is stored on this computer, in the data and profile folders.'),
          h('div', { class: 'row field' }, h('a', { class: 'button', href: '/api/export' }, 'Download my board')),
        ),
      ),
    ),
  ];
}
