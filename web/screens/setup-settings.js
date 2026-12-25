// Setup, step two: the settings form.
import { h } from '../dom.js';
import { call } from '../live.js';
import { boxId, settingFields } from './setup-fields.js';
import { draft, saved } from './setup-shared.js';

const group = (title, ...body) => h('fieldset', {}, h('legend', {}, title), body);

export function settingsStep(setup) {
  const form = h('form', { onsubmit: (e) => e.preventDefault() });
  const { text, lines, number, tick, pick } = settingFields(form, setup.data.form.values, setup.data.form.example);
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
        h('div', {}, tick('companyCheck.enabled', 'Look for new jobs every day', 'Free. Rolebook has to be running.')),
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
    setup.error,
    h(
      'div',
      { class: 'row field' },
      setup.step(
        'Save settings',
        async () => {
          try {
            await call('settings', 'PATCH', draft.changes);
          } catch (e) {
            // The server names a setting by its place in the file. Here, use the words beside the box.
            throw new Error(
              e.message.replace(/"([\w.]+)"/g, (all, path) => {
                const label = form.querySelector(`label[for="${boxId(path)}"]`);
                return label ? `"${label.textContent}"` : all;
              }),
            );
          }
          draft.changes = {};
          const { values } = (await call('setup')).form;
          const missing = [!values.name && 'your name', !values.search.roles.length && 'a job title'].filter(Boolean);
          if (!missing.length && !setup.done.about) draft.tab = 'about';
          await saved(missing.length ? `Saved. Add ${missing.join(' and ')} to finish this step.` : 'Settings saved.');
        },
        { class: 'primary' },
      ),
    ),
  );
  if (Object.keys(draft.changes).length) form.dataset.changed = '1';
  return [
    setup.data.form.problems.length > 0 && h('p', { class: 'bad field' }, setup.data.form.problems.join(' ')),
    form,
    setup.byHand('settings', 'settings.jsonc'),
  ];
}
