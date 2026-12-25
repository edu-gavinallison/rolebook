// Reads the text out of a PDF, on this computer, with no other software. It covers what word processors, browsers and
// design tools write. It never runs scripts, follows links or opens attachments: it only looks for text on pages.
// Scans (pictures of text) and password-protected files are reported, not guessed at.
import zlib from 'node:zlib';

const MOST_PAGES = 20;
const MOST_BYTES = 40_000_000; // After unpacking, so a small file can't fill the memory.
const MOST_STEPS = 2_000_000;

type Dict = { [key: string]: Value };
type Value = number | boolean | null | Name | Text | Ref | Value[] | { dict: Dict } | { op: string };
class Name {
  v: string;
  constructor(v: string) {
    this.v = v;
  }
}
class Text {
  v: string;
  constructor(v: string) {
    this.v = v;
  }
} // One character per byte.
class Ref {
  n: number;
  constructor(n: number) {
    this.n = n;
  }
}
interface Obj {
  value: Value;
  stream?: Buffer;
  at: number;
}

const SPACE = /[\0\t\n\f\r ]/;
const END = /[\0\t\n\f\r ()<>[\]{}/%]/;

/** Reads PDF values one after another. */
class Reader {
  s: string;
  i: number;
  constructor(s: string, i = 0) {
    this.s = s;
    this.i = i;
  }

  skip() {
    for (; this.i < this.s.length; this.i++) {
      if (this.s[this.i] === '%') while (this.i < this.s.length && !/[\r\n]/.test(this.s[this.i])) this.i++;
      else if (!SPACE.test(this.s[this.i])) return;
    }
  }

  /** The next value, or undefined at the end. Closing brackets come back as operators. */
  next(depth = 0): Value | undefined {
    if (depth > 50) throw new Error('nested too deeply');
    this.skip();
    const { s } = this;
    const c = s[this.i];
    if (c === undefined) return undefined;
    if (c === '/') {
      const from = ++this.i;
      while (this.i < s.length && !END.test(s[this.i])) this.i++;
      return new Name(
        s.slice(from, this.i).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))),
      );
    }
    if (c === '(') return this.string();
    if (c === '<' && s[this.i + 1] === '<') {
      this.i += 2;
      const dict: Dict = Object.create(null);
      for (;;) {
        const key = this.next(depth + 1);
        if (key === undefined || isOp(key, '>>')) return { dict };
        if (key instanceof Name) dict[key.v] = this.withRef(depth + 1);
      }
    }
    if (c === '<') {
      const to = s.indexOf('>', this.i);
      const hex = s.slice(this.i + 1, to < 0 ? s.length : to).replace(/[^0-9a-f]/gi, '');
      this.i = to < 0 ? s.length : to + 1;
      return new Text((hex.length % 2 ? `${hex}0` : hex).replace(/../g, (h) => String.fromCharCode(parseInt(h, 16))));
    }
    if (c === '[') {
      this.i++;
      const list: Value[] = [];
      for (;;) {
        const v = this.next(depth + 1);
        if (v === undefined || isOp(v, ']')) return list;
        if (isOp(v, 'R') && list.length > 1) list.splice(-2, 2, new Ref(Number(list.at(-2))));
        else list.push(v);
      }
    }
    if (c === '>' && s[this.i + 1] === '>') return ((this.i += 2), { op: '>>' });
    if (']>{})'.includes(c)) return (this.i++, { op: c });
    const from = this.i;
    while (this.i < s.length && !END.test(s[this.i])) this.i++;
    const word = s.slice(from, this.i);
    if (/^[+-]?[\d.]/.test(word)) return parseFloat(word) || 0;
    return word === 'true' ? true : word === 'false' ? false : word === 'null' ? null : { op: word };
  }

  /** A value inside a dictionary, where "12 0 R" points to another object. */
  withRef(depth: number): Value {
    const v = this.next(depth);
    if (typeof v === 'number') {
      const ref = /[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R(?![\w])/y;
      ref.lastIndex = this.i;
      if (ref.test(this.s)) return ((this.i = ref.lastIndex), new Ref(v));
    }
    return v ?? null;
  }

  string(): Text {
    const { s } = this;
    let out = '';
    let open = 1;
    for (this.i++; this.i < s.length; this.i++) {
      let c = s[this.i];
      if (c === '\\') {
        c = s[++this.i] ?? '';
        const octal = /[0-7]{1,3}/y;
        octal.lastIndex = this.i;
        const digits = octal.exec(s)?.[0];
        if (digits) {
          out += String.fromCharCode(parseInt(digits, 8) & 255);
          this.i += digits.length - 1;
        } else if (c === '\r' || c === '\n') this.i += c === '\r' && s[this.i + 1] === '\n' ? 1 : 0;
        else out += ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' } as Record<string, string>)[c] ?? c;
        continue;
      }
      if (c === '(') open++;
      if (c === ')' && --open === 0) return (this.i++, new Text(out));
      out += c;
    }
    return new Text(out);
  }
}
const isOp = (v: unknown, op: string) => (v as { op?: string })?.op === op;
const dictOf = (v: unknown): Dict => (v as { dict?: Dict })?.dict ?? {};

class File {
  objects = new Map<number, Obj>();
  unpacked = 0;

  constructor(bytes: Buffer) {
    const s = bytes.toString('latin1');
    if (/\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(s))
      throw new Error(
        "This PDF is locked, so its text can't be read. Save an unlocked copy, or paste the text instead.",
      );
    const start = /(\d{1,8})\s+\d{1,5}\s+obj(?![a-z])/g;
    for (let m = start.exec(s); m; m = start.exec(s)) {
      const r = new Reader(s, start.lastIndex);
      let value: Value;
      try {
        value = r.withRef(0);
      } catch {
        continue;
      }
      const obj: Obj = { value, at: m.index };
      r.skip();
      if (s.startsWith('stream', r.i)) {
        const from = r.i + 6 + (s.startsWith('\r\n', r.i + 6) ? 2 : 1);
        const length = dictOf(value).Length;
        const said = typeof length === 'number' ? from + length : -1;
        const to = said > 0 && /^\s*endstream/.test(s.slice(said, said + 20)) ? said : s.indexOf('endstream', from);
        obj.stream = bytes.subarray(from, to < 0 ? bytes.length : to);
        r.i = to < 0 ? s.length : to;
      }
      this.objects.set(Number(m[1]), obj); // A later copy replaces an earlier one, as in an edited file.
      start.lastIndex = Math.max(r.i, start.lastIndex);
    }
    for (const holder of [...this.objects.values()])
      if (this.name(dictOf(holder.value).Type) === 'ObjStm') this.unpackObjects(holder);
  }

  /** Newer files keep many small objects packed together. */
  unpackObjects(holder: Obj) {
    const s = this.data(holder).toString('latin1');
    const { N, First } = dictOf(holder.value);
    const index = new Reader(s);
    for (let k = 0; k < Math.min(Number(this.get(N)) || 0, 100_000); k++) {
      const [id, offset] = [Number(index.next()), Number(index.next())];
      if (!Number.isInteger(id) || !Number.isInteger(offset)) return;
      const known = this.objects.get(id);
      if (!known || known.at < holder.at)
        this.objects.set(id, { value: new Reader(s, Number(this.get(First)) + offset).withRef(0), at: holder.at });
    }
  }

  get(v: Value | undefined): Value {
    for (let i = 0; v instanceof Ref && i < 20; i++) v = this.objects.get(v.n)?.value;
    return v === undefined || v instanceof Ref ? null : v;
  }
  obj(v: Value | undefined): Obj | undefined {
    return v instanceof Ref ? this.objects.get(v.n) : undefined;
  }
  dict(v: Value | undefined): Dict {
    return dictOf(this.get(v));
  }
  list(v: Value | undefined): Value[] {
    const x = this.get(v);
    return Array.isArray(x) ? x : [];
  }
  name(v: Value | undefined): string {
    const x = this.get(v);
    return x instanceof Name ? x.v : '';
  }
  num(v: Value | undefined, fallback = 0): number {
    const x = this.get(v);
    return typeof x === 'number' ? x : fallback;
  }

  data(o: Obj): Buffer {
    let data = o.stream ?? Buffer.alloc(0);
    const { Filter } = dictOf(o.value);
    const filters = Array.isArray(this.get(Filter)) ? this.list(Filter).map((f) => this.name(f)) : [this.name(Filter)];
    for (const f of filters.filter(Boolean)) {
      if (f === 'FlateDecode' || f === 'Fl') {
        const left = MOST_BYTES - this.unpacked;
        try {
          data = zlib.inflateSync(data, {
            maxOutputLength: Math.max(1, left),
            finishFlush: zlib.constants.Z_SYNC_FLUSH,
          });
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE')
            throw new Error('This PDF is too large to read. Paste the text instead.');
          return Buffer.alloc(0);
        }
        this.unpacked += data.length;
      } else if (f === 'ASCII85Decode' || f === 'A85') data = ascii85(data.toString('latin1'));
      else return Buffer.alloc(0); // Pictures and rare kinds hold no text we can use.
    }
    return data;
  }
}

function ascii85(s: string): Buffer {
  const out: number[] = [];
  let group: number[] = [];
  const flush = () => {
    const missing = 5 - group.length;
    const n = [...group, ...Array(missing).fill(84)].reduce((a, d) => a * 85 + d, 0);
    out.push(...[n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].slice(0, 4 - missing));
    group = [];
  };
  for (const c of s.replace(/^\s*<~/, '')) {
    if (c === '~') break;
    if (c === 'z' && !group.length) out.push(0, 0, 0, 0);
    else if (c >= '!' && c <= 'u') {
      group.push(c.charCodeAt(0) - 33);
      if (group.length === 5) flush();
    }
  }
  if (group.length > 1) flush();
  return Buffer.from(out);
}

// ───────── fonts: from bytes to letters ─────────

const GLYPHS: Record<string, string> = {
  space: ' ',
  exclam: '!',
  quotedbl: '"',
  numbersign: '#',
  dollar: '$',
  percent: '%',
  ampersand: '&',
  quotesingle: "'",
  quoteright: '’',
  quoteleft: '‘',
  parenleft: '(',
  parenright: ')',
  asterisk: '*',
  plus: '+',
  comma: ',',
  hyphen: '-',
  minus: '−',
  period: '.',
  slash: '/',
  colon: ':',
  semicolon: ';',
  less: '<',
  equal: '=',
  greater: '>',
  question: '?',
  at: '@',
  bracketleft: '[',
  backslash: '\\',
  bracketright: ']',
  asciicircum: '^',
  underscore: '_',
  braceleft: '{',
  bar: '|',
  braceright: '}',
  asciitilde: '~',
  bullet: '•',
  endash: '–',
  emdash: '—',
  quotedblleft: '“',
  quotedblright: '”',
  ellipsis: '…',
  degree: '°',
  periodcentered: '·',
  copyright: '©',
  registered: '®',
  trademark: '™',
  section: '§',
  sterling: '£',
  yen: '¥',
  Euro: '€',
  cent: '¢',
  multiply: '×',
  fi: 'fi',
  fl: 'fl',
  ff: 'ff',
  ffi: 'ffi',
  ffl: 'ffl',
  germandbls: 'ß',
  ae: 'æ',
  AE: 'Æ',
  oe: 'œ',
  OE: 'Œ',
  oslash: 'ø',
  Oslash: 'Ø',
  dotlessi: 'ı',
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
};
const MARKS: Record<string, string> = {
  acute: '\u0301',
  grave: '\u0300',
  circumflex: '\u0302',
  tilde: '\u0303',
  dieresis: '\u0308',
  ring: '\u030a',
  cedilla: '\u0327',
  caron: '\u030c',
};
function glyph(name: string): string {
  const base = name.split('.')[0];
  if (GLYPHS[base]) return GLYPHS[base];
  if (/^[A-Za-z]$/.test(base)) return base;
  const code = base.match(/^(?:uni([0-9A-F]{4})|u([0-9A-F]{4,6}))$/);
  if (code) return String.fromCodePoint(Math.min(parseInt(code[1] ?? code[2], 16), 0x10ffff));
  const accented = base.match(/^([A-Za-z])(acute|grave|circumflex|tilde|dieresis|ring|cedilla|caron)$/);
  if (accented) return (accented[1] + MARKS[accented[2]]).normalize('NFC');
  return base.includes('_') ? base.split('_').map(glyph).join('') : '\ufffd';
}

const decoder = { win: new TextDecoder('windows-1252'), mac: new TextDecoder('macintosh') };
const utf16 = (s: string) => {
  let out = '';
  for (let i = 0; i + 1 < s.length; i += 2) out += String.fromCharCode((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1));
  return out;
};
const codeOf = (s: string) => [...s].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);

interface Font {
  bytes: number;
  letter: (code: number) => string;
  width: (code: number) => number;
}

/** The table a font carries to say which letter each code is. */
function readCMap(s: string): Map<number, string> {
  const map = new Map<number, string>();
  const r = new Reader(s);
  let args: Value[] = [];
  for (let v = r.next(), n = 0; v !== undefined && n < MOST_STEPS; v = r.next(), n++) {
    const op = (v as { op?: string })?.op;
    if (!op) {
      args.push(v);
      continue;
    }
    if (op === 'endbfchar')
      for (let i = 0; i + 1 < args.length; i += 2)
        if (args[i] instanceof Text && args[i + 1] instanceof Text)
          map.set(codeOf((args[i] as Text).v), utf16((args[i + 1] as Text).v));
    if (op === 'endbfrange')
      for (let i = 0; i + 2 < args.length; i += 3) {
        const [lo, hi, to] = args.slice(i, i + 3);
        if (!(lo instanceof Text) || !(hi instanceof Text)) continue;
        const from = codeOf(lo.v);
        for (let c = from; c <= Math.min(codeOf(hi.v), from + 65_535); c++) {
          if (Array.isArray(to)) {
            if (to[c - from] instanceof Text) map.set(c, utf16((to[c - from] as Text).v));
          } else if (to instanceof Text) {
            const u = utf16(to.v);
            map.set(c, u.slice(0, -1) + String.fromCharCode(u.charCodeAt(u.length - 1) + c - from));
          }
        }
      }
    args = [];
  }
  return map;
}

function readFont(f: File, v: Value): Font {
  const d = f.dict(v);
  const table = f.obj(d.ToUnicode);
  const map = table?.stream ? readCMap(f.data(table).toString('latin1')) : new Map<number, string>();
  const widths = new Map<number, number>();
  if (f.name(d.Subtype) === 'Type0') {
    const inner = f.dict(f.list(d.DescendantFonts)[0]);
    const w = f.list(inner.W).map((x) => f.get(x));
    for (let i = 0; i < w.length;) {
      const from = Number(w[i]);
      const second = w[i + 1];
      if (Array.isArray(second)) {
        second.forEach((x, k) => widths.set(from + k, f.num(x)));
        i += 2;
      } else {
        for (let c = from; c <= Math.min(Number(second), from + 65_535); c++) widths.set(c, Number(w[i + 2]));
        i += 3;
      }
    }
    const usual = f.num(inner.DW, 1000);
    return { bytes: 2, letter: (c) => map.get(c) ?? '\ufffd', width: (c) => (widths.get(c) ?? usual) / 1000 };
  }
  const encoding = f.get(d.Encoding);
  const base = encoding instanceof Name ? encoding.v : f.name(dictOf(encoding).BaseEncoding);
  const named = new Map<number, string>();
  let at = 0;
  for (const x of f.list(dictOf(encoding).Differences))
    if (typeof x === 'number') at = x;
    else if (x instanceof Name) named.set(at++, glyph(x.v));
  const first = f.num(d.FirstChar);
  f.list(d.Widths).forEach((x, k) => widths.set(first + k, f.num(x)));
  const scale = f.name(d.Subtype) === 'Type3' ? Number(f.list(d.FontMatrix)[0]) || 0.001 : 0.001;
  const symbols = /symbol|dingbat/i.test(f.name(d.BaseFont));
  const plain = base === 'MacRomanEncoding' ? decoder.mac : decoder.win;
  return {
    bytes: 1,
    // When a font has its own table and a code isn't in it, say so. A guess would be a wrong letter that looks right.
    letter: (c) =>
      map.get(c) ??
      named.get(c) ??
      (c === 32 ? ' ' : map.size ? '\ufffd' : symbols ? '•' : plain.decode(Uint8Array.of(c))),
    width: (c) => (widths.get(c) ?? 500) * scale,
  };
}

// ───────── pages: from drawing commands to lines ─────────

type Matrix = [number, number, number, number, number, number];
const times = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];
interface Piece {
  x: number;
  end: number;
  y: number;
  size: number;
  text: string;
}

function drawText(
  f: File,
  code: Buffer,
  resources: Dict,
  base: Matrix,
  pieces: Piece[],
  budget: { steps: number },
  depth = 0,
) {
  const fonts = new Map<string, Font>();
  const fontNamed = (name: string) => {
    if (!fonts.has(name)) fonts.set(name, readFont(f, f.dict(resources.Font)[name] ?? null));
    return fonts.get(name)!;
  };
  const r = new Reader(code.toString('latin1'));
  let s = { m: base, font: null as Font | null, size: 1, chars: 0, words: 0, stretch: 1, leading: 0, rise: 0 };
  const saved: (typeof s)[] = [];
  let tm: Matrix = [1, 0, 0, 1, 0, 0];
  let line: Matrix = tm;
  let args: Value[] = [];
  const n = (i: number) => (typeof args[i] === 'number' ? (args[i] as number) : 0);
  const move = (x: number, y: number) => {
    line = times([1, 0, 0, 1, x, y], line);
    tm = line;
  };
  const show = (bytes: string) => {
    if (!s.font) return;
    let text = '';
    const from = times([1, 0, 0, 1, 0, s.rise], times(tm, s.m));
    for (let i = 0; i + s.font.bytes <= bytes.length; i += s.font.bytes) {
      const c = codeOf(bytes.slice(i, i + s.font.bytes));
      text += s.font.letter(c);
      const wide = (s.font.width(c) * s.size + s.chars + (s.font.bytes === 1 && c === 32 ? s.words : 0)) * s.stretch;
      tm = times([1, 0, 0, 1, wide, 0], tm);
    }
    const to = times(tm, s.m);
    const size = Math.abs(s.size) * Math.hypot(from[2], from[3]);
    // Text that runs sideways or has no size isn't part of the résumé.
    if (text && size > 1 && Math.abs(from[1]) < Math.abs(from[0]) + 1e-6)
      pieces.push({ x: from[4], end: to[4], y: from[5], size, text });
  };
  for (let v = r.next(); v !== undefined; v = r.next()) {
    if (++budget.steps > MOST_STEPS) throw new Error('This PDF is too large to read. Paste the text instead.');
    const op = (v as { op?: string })?.op;
    if (!op) {
      args.push(v);
      continue;
    }
    const last = args.at(-1);
    switch (op) {
      case 'q':
        saved.push({ ...s });
        break;
      case 'Q':
        s = saved.pop() ?? s;
        break;
      case 'cm':
        s.m = times([n(0), n(1), n(2), n(3), n(4), n(5)], s.m);
        break;
      case 'BT':
        tm = line = [1, 0, 0, 1, 0, 0];
        break;
      case 'Tf':
        if (args[0] instanceof Name) {
          s.font = fontNamed(args[0].v);
          s.size = n(1);
        }
        break;
      case 'Tc':
        s.chars = n(0);
        break;
      case 'Tw':
        s.words = n(0);
        break;
      case 'Tz':
        s.stretch = n(0) / 100;
        break;
      case 'TL':
        s.leading = n(0);
        break;
      case 'Ts':
        s.rise = n(0);
        break;
      case 'Td':
        move(n(0), n(1));
        break;
      case 'TD':
        s.leading = -n(1);
        move(n(0), n(1));
        break;
      case 'Tm':
        tm = line = [n(0), n(1), n(2), n(3), n(4), n(5)];
        break;
      case 'T*':
        move(0, -s.leading);
        break;
      case '"':
        s.words = n(0);
        s.chars = n(1); // falls through
      case "'":
        move(0, -s.leading); // falls through
      case 'Tj':
        if (last instanceof Text) show(last.v);
        break;
      case 'TJ':
        for (const x of Array.isArray(last) ? last : [])
          if (x instanceof Text) show(x.v);
          else if (typeof x === 'number') tm = times([1, 0, 0, 1, (-x / 1000) * s.size * s.stretch, 0], tm);
        break;
      case 'Do': {
        const form = last instanceof Name ? f.obj(f.dict(resources.XObject)[last.v]) : undefined;
        const d = dictOf(form?.value);
        if (form?.stream && f.name(d.Subtype) === 'Form' && depth < 5) {
          const m = f.list(d.Matrix).map((x) => f.num(x)) as Matrix;
          drawText(
            f,
            f.data(form),
            d.Resources ? f.dict(d.Resources) : resources,
            m.length === 6 ? times(m, s.m) : s.m,
            pieces,
            budget,
            depth + 1,
          );
        }
        break;
      }
      case 'ID': {
        // A small picture inside the page. Skip its bytes.
        const end = /[\s]EI(?=[\s]|$)/g;
        end.lastIndex = r.i;
        r.i = end.exec(r.s) ? end.lastIndex : r.s.length;
      }
    }
    args = [];
  }
}

/** Pieces in the order they were written, joined into lines. A wide gap, as before a date on the right, becomes a tab. */
function toLines(pieces: Piece[]): string {
  let out = '';
  let last: Piece | null = null;
  for (const p of pieces) {
    if (last) {
      const size = Math.max(last.size, p.size);
      const gap = p.x - last.end;
      if (Math.abs(p.y - last.y) < size * 0.5 && gap > -size)
        out += gap > size * 1.6 ? '\t' : gap > size * 0.16 ? ' ' : '';
      else out += Math.abs(last.y - p.y) > size * 2.1 ? '\n\n' : '\n';
    }
    out += p.text;
    last = p;
  }
  return out;
}

export function pdfText(bytes: Buffer): string {
  const f = new File(bytes);
  const root = [...f.objects.values()].filter((o) => f.name(dictOf(o.value).Type) === 'Catalog').at(-1);
  const pages: string[] = [];
  const seen = new Set<Value>();
  const budget = { steps: 0 };
  const walk = (v: Value | undefined, resources: Dict) => {
    const node = f.get(v);
    if (!node || seen.has(node) || pages.length >= MOST_PAGES) return;
    seen.add(node);
    const d = dictOf(node);
    const mine = d.Resources ? f.dict(d.Resources) : resources;
    if (d.Kids) return f.list(d.Kids).forEach((k) => walk(k, mine));
    const parts = Array.isArray(f.get(d.Contents)) ? f.list(d.Contents) : [d.Contents];
    const code = Buffer.concat(
      parts.flatMap((c) => {
        const o = f.obj(c);
        return o?.stream ? [f.data(o), Buffer.from('\n')] : [];
      }),
    );
    const pieces: Piece[] = [];
    drawText(f, code, mine, [1, 0, 0, 1, 0, 0], pieces, budget);
    pages.push(toLines(pieces));
  };
  walk(dictOf(root?.value).Pages, {});
  return pages.join('\n\n');
}
