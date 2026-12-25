// Turns the file someone drops in into plain text. It happens on this computer: nothing is sent anywhere, and nothing
// inside the file is run. The type is worked out from the file's contents, never from its name.
import zlib from 'node:zlib';
import { pdfText } from './pdf.ts';

export const MOST_FILE_BYTES = 5_000_000;
const MOST_LETTERS = 40_000;
const PASTE = 'Copy the text and paste it instead.';

/** The files inside a .docx, which is a .zip. Only the ones asked for are unpacked. */
export function unzip(b: Buffer, wanted: RegExp): Map<string, string> {
  const out = new Map<string, string>();
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0 || end + 22 > b.length) throw new Error(`This Word file is damaged. ${PASTE}`);
  let at = b.readUInt32LE(end + 16);
  let left = 20_000_000;
  for (let n = b.readUInt16LE(end + 10); n > 0 && at + 46 <= b.length && b.readUInt32LE(at) === 0x02014b50; n--) {
    const [method, packed, nameLength, extra, note, start] = [
      b.readUInt16LE(at + 10),
      b.readUInt32LE(at + 20),
      b.readUInt16LE(at + 28),
      b.readUInt16LE(at + 30),
      b.readUInt16LE(at + 32),
      b.readUInt32LE(at + 42),
    ];
    const name = b.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extra + note;
    if (!wanted.test(name) || start + 30 > b.length) continue;
    const from = start + 30 + b.readUInt16LE(start + 26) + b.readUInt16LE(start + 28);
    const raw = b.subarray(from, from + packed);
    const data = method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, left) }) : raw;
    left -= data.length;
    out.set(name, data.toString('utf8'));
  }
  return out;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (all, dec, hex, name) => {
    if (name) return NAMED[name.toLowerCase()];
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

/** The text of one Word part, a line for each paragraph. */
function wordText(xml: string): string {
  let out = '';
  let line = '';
  let bullet = false;
  let inProps = false;
  let skip = 0; // Older copies of text boxes, and text deleted with "track changes" on.
  const flush = () => {
    out += `${bullet && line.trim() ? '• ' : ''}${line.trimEnd()}\n`;
    line = '';
    bullet = false;
  };
  for (const [, close, tag, attrs, self, text] of xml.matchAll(/<(\/?)([\w:]+)([^<>]*?)(\/?)>([^<]*)/g)) {
    if (tag === 'mc:Fallback' || tag === 'w:del') {
      if (!self) skip += close ? -1 : 1;
    }
    if (skip > 0) continue;
    if (tag === 'w:p') {
      if (!self && (close || line.trim())) flush();
    } else if (tag === 'w:pPr') inProps = !close && !self;
    else if (tag === 'w:numId' && inProps) bullet = !/w:val="0"/.test(attrs);
    else if (tag === 'w:pStyle' && /ListBullet/i.test(attrs)) bullet = true;
    else if (inProps) continue;
    else if (tag === 'w:t' && !close) line += unescape(text);
    else if (tag === 'w:tab' || tag === 'w:ptab') line += '\t';
    else if (tag === 'w:br' || tag === 'w:cr') line += '\n';
    else if (tag === 'w:noBreakHyphen') line += '-';
    else if (tag === 'w:sym') line += '•';
  }
  if (line.trim()) flush();
  return out;
}

function docxText(b: Buffer): string {
  const parts = unzip(b, /^word\/(document|header\d*|footer\d*)\.xml$/);
  if (!parts.has('word/document.xml'))
    throw new Error(`That isn't a Word document. Use a PDF, a Word .docx or a text file, or ${PASTE.toLowerCase()}`);
  // Names and contact details often sit in the page header. The same header can be stored several times.
  const some = (kind: string) =>
    [...new Set([...parts].filter(([n]) => n.startsWith(`word/${kind}`)).map(([, x]) => wordText(x).trim()))].filter(
      Boolean,
    );
  return [...some('header'), wordText(parts.get('word/document.xml')!), ...some('footer')].join('\n\n');
}

/** One kind of space, bullet and line end, and no invisible characters. */
export function tidy(text: string): string {
  return text
    .replace(/[\ufb00-\ufb06]/g, (c) => c.normalize('NFKD')) // "ﬁ" drawn as one letter
    .replace(/[\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/[\uf000-\uf0ff●▪■◦‣∙⁃➢✓]/g, '•')
    .replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[\0-\x08\x0b-\x1f\x7f]/g, '')
    .split('\n')
    .map((l) =>
      l
        .replace(/ {2,}/g, ' ')
        .replace(/ *\t[\t ]*/g, '\t')
        .replace(/^•\s*/, '• ')
        .trim(),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function readResumeFile(b: Buffer): string {
  if (!b.length) throw new Error('That file is empty.');
  if (b.length > MOST_FILE_BYTES) throw new Error(`That file is larger than 5 MB. ${PASTE}`);
  let text: string;
  try {
    if (b.subarray(0, 1024).includes('%PDF-')) text = pdfText(b);
    else if (b.readUInt32BE(0) === 0x504b0304) text = docxText(b);
    else if (b.length > 4 && b.readUInt32BE(0) === 0xd0cf11e0)
      throw new Error('This is an older Word file. Open it in Word and save it as .docx or PDF first.');
    else if (b.toString('latin1', 0, 5) === '{\\rtf')
      throw new Error('This is a rich text file. Save it as .docx or PDF first, or paste the text instead.');
    else text = plainText(b);
  } catch (e) {
    // Our own messages end with what to do. Anything else came from a damaged file.
    if (/paste|save/i.test((e as Error).message)) throw e;
    throw new Error(`This file couldn't be read. It may be damaged. ${PASTE}`);
  }
  text = tidy(text);
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 40)
    throw new Error(`There's almost no text in this file. It may be a scan, which is a picture of a page. ${PASTE}`);
  if ((text.match(/\ufffd/g)?.length ?? 0) > letters * 0.03)
    throw new Error(`This file's letters can't be read reliably. ${PASTE}`);
  return checkLength(text);
}

export function checkLength(text: string): string {
  if (text.length > MOST_LETTERS)
    throw new Error('That is much longer than a résumé. Leave out everything else, then paste the text instead.');
  return text;
}

function plainText(b: Buffer): string {
  const wide = b[0] === 0xff && b[1] === 0xfe;
  const wrongKind = "This isn't a PDF, Word or text file. Use one of those, or copy the text and paste it instead.";
  let text: string;
  try {
    text = new TextDecoder(wide ? 'utf-16le' : 'utf-8', { fatal: !wide }).decode(b);
  } catch {
    throw new Error(wrongKind);
  }
  if (text.includes('\0')) throw new Error(wrongKind);
  return text;
}
