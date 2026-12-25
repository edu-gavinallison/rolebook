// A role's posting card: the text, and a box to paste or change it.
import { h } from '../dom.js';
import { card } from '../parts.js';

/** `unsaved` gives the text you changed and haven't saved, or null. */
export function postingPanel(j, save) {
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

  const panel = card(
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
  return { panel, unsaved: () => (postingBox.dataset.changed ? postingBox.value : null) };
}
