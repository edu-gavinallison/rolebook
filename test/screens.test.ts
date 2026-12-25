// Opens every screen of the app against the demo's data, with just enough of a pretend browser to run the real code in
// web/. It can't judge how a page looks, but a broken import, a misspelled name or a crash on any screen fails here.
process.env.TEST_DEMO = '1';
await import('./setup.ts');
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';

const { createServer } = await import('../server/http.ts');
const { fillSampleBoard } = await import('../server/demo-data.ts');

class El {
  static byId = new Map<string, El>();
  children: (El | string)[] = [];
  attributes: Record<string, string> = {};
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  listeners: Record<string, (e: any) => any> = {};
  open = false;
  hidden = false;
  disabled = false;
  value = '';
  tag: string;
  constructor(tag: string) {
    this.tag = tag;
  }
  id = '';
  htmlFor = '';
  href = '';
  clientHeight = 100;
  classList = { toggle: () => {}, add: () => {}, remove: () => {} };
  append(...c: (El | string)[]) {
    this.children.push(...c);
  }
  replaceChildren(...c: (El | string)[]) {
    this.children = c;
  }
  setAttribute(k: string, v: unknown) {
    this.attributes[k] = String(v);
    if (k === 'data-changed') this.dataset.changed = String(v);
  }
  removeAttribute(k: string) {
    delete this.attributes[k];
    if (k === 'data-changed') delete this.dataset.changed;
  }
  addEventListener(name: string, fn: (e: any) => any) {
    this.listeners[name] = fn;
  }
  focus() {}
  blur() {}
  select() {}
  remove() {}
  close() {
    this.open = false;
  }
  showModal() {
    this.open = true;
  }
  all(): El[] {
    return this.children.flatMap((c) => (typeof c === 'string' ? [] : [c, ...c.all()]));
  }
  querySelector(tag: string): El | null {
    return this.all().find((e) => e.tag === tag) ?? null;
  }
  get textContent(): string {
    return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
  }
  set textContent(v: string) {
    this.children = [v];
  }
}

const listeners: Record<string, (e: any) => any> = {};
const main = new El('main');
const parts: Record<string, El> = { main };
const server = createServer();
let base = '';
const copied: string[] = [];
const sent: { path: string; body: any }[] = [];

const page = {
  title: '',
  hidden: false,
  activeElement: null,
  body: new El('body'),
  getElementById: (id: string) => (parts[id] ??= new El('div')),
  createElement: (tag: string) => new El(tag),
  createElementNS: (_: string, tag: string) => new El(tag),
  querySelector: (q: string) => (q === '[data-changed]' ? (main.all().find((e) => e.dataset.changed) ?? null) : null),
  querySelectorAll: () => [],
  addEventListener: () => {},
  execCommand: (what: string) => {
    copied.push(what);
    return true;
  },
};
const realFetch = globalThis.fetch;
const where = { hash: '', replace: () => {} };

before(async () => {
  fillSampleBoard();
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
  Object.assign(globalThis, {
    document: page,
    window: { addEventListener: (n: string, f: any) => (listeners[n] = f) },
    location: where,
    HTMLElement: El,
    FormData: class {
      form: El;
      constructor(form: El) {
        this.form = form;
      }
      get(name: string) {
        return new Map(this as unknown as Iterable<[string, string]>).get(name) ?? null;
      }
      *[Symbol.iterator]() {
        for (const e of this.form.all()) {
          const name = (e as any).name ?? e.attributes.name;
          if (name) yield [name, e.value];
        }
      }
    },
    scrollY: 0,
    innerHeight: 900,
    scrollTo: () => {},
    confirm: () => true,
    fetch: async (path: string, init: any = {}) => {
      if (init.method && init.method !== 'GET')
        sent.push({ path, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
      return realFetch(base + path, init);
    },
  });
  await import('../web/app.js' as string);
  await until(() => main.querySelector('h1'));
});
after(() => {
  server.close();
  server.closeAllConnections();
  setTimeout(() => process.exit(), 50).unref(); // The page keeps asking for news, as it does in a browser.
});

async function until<T>(ready: () => T): Promise<NonNullable<T>> {
  for (let i = 0; i < 200; i++) {
    const v = ready();
    if (v) return v as NonNullable<T>;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`Nothing after 2 seconds. The page says: ${main.textContent.slice(0, 200)}`);
}
async function open(hash: string, heading: RegExp) {
  where.hash = hash;
  main.replaceChildren();
  await listeners.hashchange({ oldURL: `${base}/#/` });
  await until(() => heading.test(main.querySelector('h1')?.textContent ?? ''));
}
const button = (label: RegExp) => {
  const b = main.all().find((e) => e.tag === 'button' && label.test(e.textContent));
  assert.ok(b, `a button like ${label}`);
  return b;
};

test('every screen opens', async () => {
  for (const [hash, heading] of [
    ['#/', /^Good (morning|afternoon|evening), /],
    ['#/new', /^New jobs$/],
    ['#/board', /^Board$/],
    ['#/board/done', /^Finished roles$/],
    ['#/people', /^People$/],
    ['#/companies', /^Companies$/],
    ['#/setup', /^Setup$/],
    ['#/role/1', /^Customer Success Associate$/],
    ['#/role/2', /^Implementation Specialist$/],
    ['#/role/999', /^That page isn't here$/],
  ] as const)
    await open(hash, heading);
});

test('each step of Setup opens', async () => {
  await open('#/setup', /^Setup$/);
  for (const [tab, label] of [
    [/^Settings/, 'Save settings'],
    [/^About you/, 'Save this text'],
    [/^Résumé/, 'Use this text'],
  ] as const) {
    button(tab).listeners.click({});
    await until(() => main.all().some((e) => e.tag === 'button' && e.textContent === label));
  }
});

test('every copy button works, also where the browser keeps its clipboard to itself', async () => {
  await open('#/people', /^People$/);
  // Over plain http from a phone there is no navigator.clipboard, just as here.
  const before = copied.length;
  await button(/^Copy LinkedIn message$/).listeners.click({});
  await until(() => copied.length > before);
  assert.match(page.getElementById('toast').textContent, /^Copied\. Nothing was sent\.$/);
});

test('notes save only what you changed, and never over a newer note from another device', async () => {
  const patch = (body: object) =>
    realFetch(`${base}/api/jobs/1`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  await patch({ notes: '', next_step: 'Call them' });
  await open('#/role/1', /^Customer Success Associate$/);
  const notes = main.all().find((e) => e.id === 'notes')!;
  const form = main.all().find((e) => e.tag === 'form' && e.all().includes(notes))!;
  const type = async (text: string): Promise<string> => {
    notes.value = text;
    form.listeners.input({});
    form.listeners.submit({ preventDefault: () => {} });
    const said = () => form.all().find((e) => e.attributes.role === 'status')!.textContent;
    await until(() => /^(Saved|Not saved)\./.test(said()));
    return said();
  };
  await patch({ next_step: 'Send the form' }); // On the phone, while this page is open.
  assert.equal(await type('From the laptop'), 'Saved.');
  assert.deepEqual(Object.keys(sent.at(-1)!.body), ['notes', 'was']);
  const job = async () => ((await (await realFetch(`${base}/api/jobs/1`)).json()) as any).job;
  assert.equal((await job()).next_step, 'Send the form');

  await patch({ notes: 'From the phone' });
  assert.match(await type('From the laptop again'), /^Not saved\. This was changed in another window/);
  assert.equal((await job()).notes, 'From the phone');
  delete form.dataset.changed;
});

test('when finding people fails, the People tab says why', async () => {
  const { run } = await import('../server/db.ts');
  run(`UPDATE jobs SET people_problem = 'Your credit balance is too low.' WHERE id = 1`);
  await open('#/role/1', /^Customer Success Associate$/);
  assert.match(main.textContent, /Finding people didn't work\. Your credit balance is too low\./);
  run('UPDATE jobs SET people_problem = NULL');
});

test('a posting that is too long is refused, not cut', async () => {
  const res = await realFetch(`${base}/api/jobs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ company: 'Long (demo)', title: 'Baker', posting_text: 'x'.repeat(60_001) }),
  });
  assert.equal(res.status, 400);
  assert.match(((await res.json()) as any).error, /too long to save/);
});

test('the sign-in page sends the token that was typed', async () => {
  // The form is built from the real page, so the script and the page can't drift apart.
  const html = fs.readFileSync(new URL('../web/signin.html', import.meta.url), 'utf8');
  const form = (parts.form = new El('form'));
  for (const [, attributes] of html.matchAll(/<input\s([^>]*)>/g)) {
    const input = new El('input');
    for (const [, k, v] of attributes.matchAll(/([\w-]+)="([^"]*)"/g)) input.setAttribute(k, v);
    input.value = 'the-token-that-was-typed';
    form.append(input);
  }
  await import('../web/signin.js' as string);
  await form.listeners.submit({ preventDefault: () => {} });
  assert.deepEqual(sent.at(-1), { path: '/api/signin', body: { token: 'the-token-that-was-typed' } });
});
