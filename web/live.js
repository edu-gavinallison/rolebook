// Talking to the server, and keeping the page up to date.
import { $, h } from './dom.js';

/** Everything the server last said. Read it anywhere; only this file changes it. */
export let state = null;
let seen = '';

/** app.js says how to draw the page, so this file doesn't need to know the screens. */
let draw = async () => {};
export const drawWith = (fn) => (draw = fn);
export const redraw = () => draw();

/** What the current screen does before another replaces it, such as saving. A false answer means stay. */
export let leaving = null;
export const beforeLeaving = (check) => (leaving = check);

/** Reload what the server knows, without redrawing. */
export async function reload() {
  state = await call('state');
}

export async function call(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers:
        method === 'GET'
          ? {}
          : { 'content-type': body instanceof Blob ? 'application/octet-stream' : 'application/json' },
      body: method === 'GET' ? undefined : body instanceof Blob ? body : JSON.stringify(body ?? {}),
    });
  } catch {
    throw new Error("Rolebook isn't answering. Check that it's still running.");
  }
  if (res.status === 401) location.replace('/signin.html');
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong.');
  return data;
}

let toastTimer;
export function toast(message) {
  $('toast').replaceChildren(h('p', {}, message));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').replaceChildren(), Math.max(5000, message.length * 70));
}

/** Run a change, show what happened, then refresh. */
export async function act(task, done) {
  try {
    const result = await task();
    if (done) toast(typeof done === 'function' ? done(result) : done);
    await refresh(true);
    return result;
  } catch (e) {
    toast(e.message);
    return null;
  }
}

/** Don't redraw under someone's hands. */
const busyTyping = () =>
  $('dialog').open ||
  /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) ||
  document.querySelector('[data-changed]');

export async function refresh(force = false) {
  const next = await call('state');
  const text = JSON.stringify(next);
  state = next;
  drawWork();
  if ((force && !document.querySelector('[data-changed]')) || (text !== seen && !busyTyping())) {
    seen = text;
    await draw();
  }
}

let timer;
export async function poll() {
  clearTimeout(timer);
  try {
    if (!document.hidden) await refresh();
  } catch (e) {
    if (state) toast(e.message);
    else $('main').replaceChildren(h('p', { class: 'bad' }, e.message));
  }
  timer = setTimeout(poll, state?.work.length ? 1500 : 15_000);
}
document.addEventListener('visibilitychange', () => document.hidden || poll());

function drawWork() {
  $('work').replaceChildren(
    ...state.work.map((w) =>
      h(
        'div',
        {},
        h('span', { class: 'spin' }),
        h('p', {}, h('b', {}, w.label), w.step && h('span', { class: 'quiet' }, h('br'), w.step)),
      ),
    ),
  );
}
export const working = (key) => state.work.some((w) => w.key === key);
