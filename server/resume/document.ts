// Turns a résumé or letter into a Word file and a page to print or save as PDF. No outside programs needed.
import zlib from 'node:zlib';
import type { Resume } from './parse.ts';

type PageSize = 'letter' | 'a4';

export const escapeHtml = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
/** XML has no way to write most control characters, and Word refuses a file that contains one. */
const xml = (s: string) => escapeHtml(s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ''));

/** "Company | Title | Place | Dates": the last part goes to the right edge when it holds a date. */
function splitHeading(parts: string[]): { left: string[]; right: string } {
  const last = parts.at(-1) ?? '';
  return parts.length > 1 && /\d{4}|present|current/i.test(last)
    ? { left: parts.slice(0, -1), right: last }
    : { left: parts, right: '' };
}

// ───────── Word ─────────

/** A .zip file, which is what a .docx is. */
export function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, 'utf8');
    const packed = zlib.deflateRawSync(data);
    const file = Buffer.from(name);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // version needed
    common.writeUInt16LE(0x0800, 2); // names are UTF-8
    common.writeUInt16LE(8, 4); // deflate
    common.writeUInt16LE(0x21, 8); // a fixed date, so files carry no trace of when they were made
    common.writeUInt32LE(zlib.crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(file.length, 22);
    parts.push(Buffer.from([0x50, 0x4b, 3, 4]), common, file, packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    index.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, tail, file);
    offset += 30 + file.length + packed.length;
  }
  const directory = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

const PAGE = { letter: { w: 12240, h: 15840 }, a4: { w: 11906, h: 16838 } };
const MARGIN = 1008; // 0.7 inch, in twentieths of a point

interface ParaOpts {
  size?: number;
  center?: boolean;
  before?: number;
  after?: number;
  rule?: boolean;
  bullet?: boolean;
  tab?: number;
  heading?: number;
}
const wordRun = (text: string, size: number, bold = false) =>
  `<w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr>${text
    .split('\t')
    .map((t) => `<w:t xml:space="preserve">${xml(t)}</w:t>`)
    .join('<w:tab/>')}</w:r>`;
function para(runs: [string, boolean?][], o: ParaOpts = {}): string {
  const props = [
    o.heading ? `<w:pStyle w:val="Heading${o.heading}"/>` : '',
    o.bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : '',
    o.rule ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="808080"/></w:pBdr>' : '',
    o.tab ? `<w:tabs><w:tab w:val="right" w:pos="${o.tab}"/></w:tabs>` : '',
    `<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 40}"/>`,
    o.center ? '<w:jc w:val="center"/>' : '',
  ].join('');
  return `<w:p><w:pPr>${props}</w:pPr>${runs.map(([t, bold]) => wordRun(t, o.size ?? 21, bold)).join('')}</w:p>`;
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const OFFICE = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function docx(body: string[], author: string, title: string, size: PageSize): Buffer {
  const heading = (n: number) =>
    `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="${n - 1}"/></w:pPr></w:style>`;
  return zip({
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${OFFICE}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${OFFICE}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${OFFICE}.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/></Relationships>`,
    'docProps/core.xml': `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(title)}</dc:title><dc:creator>${xml(author)}</dc:creator></cp:coreProperties>`,
    'word/styles.xml': `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="21"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${heading(1)}${heading(2)}${heading(3)}</w:styles>`,
    'word/numbering.xml': `${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="284" w:hanging="227"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
    'word/document.xml': `${HEAD}<w:document ${W}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="${PAGE[size].w}" w:h="${PAGE[size].h}"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  });
}

export function resumeDocx(r: Resume, size: PageSize): Buffer {
  const tab = PAGE[size].w - 2 * MARGIN;
  const body = [
    para([[r.name, true]], { size: 36, center: true, heading: 1 }),
    para([[r.contact]], { size: 20, center: true, after: 80 }),
  ];
  for (const s of r.sections) {
    body.push(para([[s.title.toUpperCase(), true]], { size: 22, before: 160, after: 60, rule: true, heading: 2 }));
    for (const e of s.entries) {
      const { left, right } = splitHeading(e.heading);
      if (left.length) {
        const rest = [left.slice(1).join(', '), right && `\t${right}`];
        body.push(
          para([[left[0], true], [`${rest[0] ? `, ${rest[0]}` : ''}${rest[1] || ''}`]], {
            before: 60,
            tab,
            heading: 3,
          }),
        );
      }
      for (const l of e.lines) {
        if (l.kind === 'skills')
          body.push(para([[`${l.label}: `, true], [l.text.slice(l.text.indexOf(':') + 1).trim()]]));
        else body.push(para([[l.text]], { bullet: l.kind === 'bullet' }));
      }
    }
  }
  return docx(body, r.name, `${r.name} résumé`, size);
}

/** The letter's paragraphs, signed with your name. Letters made by the first release already end with one. */
const paragraphs = (letter: string, name: string) => {
  const all = letter
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  return all.at(-1) === name ? all : [...all, name];
};

export function letterDocx(r: Resume, letter: string, size: PageSize): Buffer {
  const body = [
    para([[r.name, true]], { size: 32 }),
    para([[r.contact]], { size: 20, after: 320 }),
    ...paragraphs(letter, r.name).map((p) => para([[p]], { size: 22, after: 180 })),
  ];
  return docx(body, r.name, `${r.name} cover letter`, size);
}

// ───────── print page ─────────

const printPage = (title: string, size: PageSize, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title><link rel="stylesheet" href="/print.css"><link rel="stylesheet" href="/print-${size}.css">
<script type="module" src="/print.js"></script></head>
<body><div class="bar"><button id="print" type="button">Print or save as PDF</button><p id="length" role="status"></p></div>
<main class="sheet">${body}</main></body></html>`;

export function resumeHtml(r: Resume, size: PageSize): string {
  const e = escapeHtml;
  const sections = r.sections
    .map(
      (s) =>
        `<section><h2>${e(s.title)}</h2>${s.entries
          .map((en) => {
            const { left, right } = splitHeading(en.heading);
            const head = left.length
              ? `<h3><span><b>${e(left[0])}</b>${left.length > 1 ? `, ${e(left.slice(1).join(', '))}` : ''}</span><span>${e(right)}</span></h3>`
              : '';
            // In your order. Bullets that follow each other share one list.
            const lines = en.lines
              .map((l) =>
                l.kind === 'bullet'
                  ? `<ul><li>${e(l.text)}</li></ul>`
                  : l.kind === 'skills'
                    ? `<p><b>${e(l.label)}:</b> ${e(l.text.slice(l.text.indexOf(':') + 1).trim())}</p>`
                    : `<p>${e(l.text)}</p>`,
              )
              .join('')
              .replaceAll('</ul><ul>', '');
            return `${head}${lines}`;
          })
          .join('')}</section>`,
    )
    .join('');
  return printPage(`${r.name} résumé`, size, `<header><h1>${e(r.name)}</h1><p>${e(r.contact)}</p></header>${sections}`);
}

export const letterHtml = (r: Resume, letter: string, size: PageSize) =>
  printPage(
    `${r.name} cover letter`,
    size,
    `<div class="letter"><h1>${escapeHtml(r.name)}</h1><p>${escapeHtml(r.contact)}</p>${paragraphs(letter, r.name)
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join('')}</div>`,
  );
