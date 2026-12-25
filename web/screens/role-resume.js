// A role's résumé card: the files, and each changed line beside your own.
import { h } from '../dom.js';
import { count } from '../words.js';

/** `kit` is what was made for this role, if anything. `building` is true while a new one is being written. */
export function resumeCard(id, kit, building, tailor) {
  const k = kit?.kit;
  return h(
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
    k && made(id, k, kit.outdated),
  );
}

function made(id, k, outdated) {
  return [
    outdated &&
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
  ];
}
