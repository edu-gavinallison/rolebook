// Opens every screen of the app against the demo's data, with just enough of a pretend browser to run the real code in
// web/. It can't judge how a page looks, but a broken import, a misspelled name or a crash on any screen fails here.
process.env.TEST_DEMO = '1';
await import('./setup.ts');
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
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
