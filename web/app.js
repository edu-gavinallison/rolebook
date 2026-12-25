// The Rolebook app: plain JavaScript, no build step. This file shows the right screen; each screen is in screens/.
import { $, h, icon } from './dom.js';
import { beforeLeaving, drawWith, leaving, poll, state } from './live.js';
import { head } from './parts.js';
import { boardScreen } from './screens/board.js';
import { companiesScreen } from './screens/companies.js';
import { newScreen } from './screens/new-jobs.js';
import { peopleScreen } from './screens/people.js';
import { home, roleScreen } from './screens/role.js';
import { setupScreen } from './screens/setup.js';
import { todayScreen } from './screens/today.js';

const NAV = [
  ['', 'today', 'Today'],
  ['new', 'jobs', 'New jobs'],
  ['board', 'board', 'Board'],
  ['people', 'people', 'People'],
  ['companies', 'companies', 'Companies'],
  ['setup', 'setup', 'Setup'],
];
const route = () => location.hash.replace(/^#\/?/, '').split('/');

let staying = false;
let drawing = 0;
async function draw(moved = false) {
  if (!state) return;
  const mine = ++drawing;
  const [page, arg] = route();
  let view;
  try {
    view =
      page === 'new'
        ? newScreen()
        : page === 'board'
          ? boardScreen(arg)
          : page === 'role'
            ? await roleScreen(arg)
            : page === 'people'
              ? peopleScreen()
              : page === 'companies'
                ? await companiesScreen()
                : page === 'setup'
                  ? await setupScreen()
                  : todayScreen();
  } catch (e) {
    view = [head("That page isn't here", e.message), h('a', { class: 'button', href: '#/board' }, 'Go to the board')];
  }
  if (mine !== drawing) return; // A newer page won while this one was loading.
  const waiting = state.contacts.filter((c) => c.status === 'to_contact').length;
  $('nav').replaceChildren(
    h(
      'ul',
      {},
      NAV.map(([path, name, label]) =>
        h(
          'li',
          {},
          h(
            'a',
            {
              href: `#/${path}`,
              'aria-current':
                page === path || (page === 'role' && path === home(state.jobs.find((j) => j.id === Number(arg))))
                  ? 'page'
                  : null,
            },
            icon(name),
            label,
            name === 'people' &&
              waiting > 0 &&
              h('span', { class: 'count', 'aria-label': `${waiting} to contact` }, String(waiting)),
          ),
        ),
      ),
    ),
  );
  $('demo-note').hidden = !state.demo;
  const y = scrollY;
  const focused = document.activeElement?.id;
  $('main').replaceChildren(...view.flat().filter(Boolean));
  // The cards beside a long list stay in view, if there's room for all of them.
  for (const side of document.querySelectorAll('.side-cards'))
    side.classList.toggle('stays', side.clientHeight < innerHeight - 40);
  const title = $('main').querySelector('h1');
  document.title = `${title?.textContent ?? 'Rolebook'} | Rolebook`;
  if (moved) {
    scrollTo(0, 0);
    title?.focus({ preventScroll: true });
  } else {
    if (focused) $(focused)?.focus({ preventScroll: true }); // Keep a keyboard user's place.
    scrollTo(0, y);
  }
}
window.addEventListener('hashchange', async (e) => {
  if (staying) return (staying = false);
  if (leaving && !(await leaving())) {
    staying = true;
    return (location.hash = new URL(e.oldURL).hash);
  }
  beforeLeaving(null);
  draw(true);
});
window.addEventListener('beforeunload', (e) => document.querySelector('[data-changed]') && e.preventDefault());

drawWith(draw);
poll();
