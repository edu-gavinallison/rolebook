// From the plain text of a résumé to resume.md. Either Claude sorts the lines, or simple rules do it for free. Both only
// decide what goes where: compareWords() then checks the result against the original, word for word.
import { ask } from '../ai/claude.ts';
import { fillPrompt, untrusted } from '../ai/prompts.ts';
import type { Settings } from '../settings.ts';
import { CONTACT_TITLE, parseResume, slug } from './parse.ts';

interface DraftEntry {
  heading: string[];
  lines: { bullet: boolean; text: string }[];
}
export interface Draft {
  name: string;
  contact: string[];
  sections: { title: string; entries: DraftEntry[] }[];
}

/** One piece of text that can't be mistaken for a mark in the layout. */
const piece = (v: unknown, most = 2000) =>
  String(v ?? '')
    .replace(/<!--|-->/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:#{1,6}|[-*•])\s+/, '')
    .slice(0, most);
const list = (v: unknown): any[] => (Array.isArray(v) ? v.slice(0, 200) : []);

/** Accept only the expected shape, whatever the AI sent. */
export function cleanDraft(v: any): Draft {
  const sections: Draft['sections'] = [];
  for (const s of list(v?.sections)) {
    const title = piece(s?.title, 80) || 'Other';
    const entries = list(s?.entries)
      .map((e) => ({
        heading: list(e?.heading)
          .map((x) => piece(x, 300).replace(/\s*\|\s*/g, ', '))
          .filter(Boolean),
        lines: list(e?.lines)
          .map((l) => ({ bullet: l?.bullet !== false, text: piece(l?.text) }))
          .filter((l) => l.text),
      }))
      .filter((e) => e.heading.length || e.lines.length);
    // Two sections with one name can't both be kept apart later, so they become one.
    const same = sections.find((x) => slug(x.title, 200) === slug(title, 200));
    if (same) same.entries.push(...entries);
    else if (entries.length) sections.push({ title, entries });
  }
  return {
    name: piece(v?.name, 120),
    contact: list(v?.contact)
      .map((c) => piece(c, 300))
      .filter(Boolean),
    sections,
  };
}

export function toMarkdown(d: Draft): string {
  const out = [`# ${d.name}`, '', d.contact.join(' | ')];
  for (const s of d.sections) {
    out.push('', `## ${s.title}`);
    for (const e of s.entries) {
      if (e.heading.length) out.push('', `### ${e.heading.join(' | ')}`);
      out.push('', ...e.lines.map((l) => (l.bullet ? `- ${l.text}` : l.text)));
    }
  }
  return `${out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`;
}

// ───────── the check ─────────

const USUAL_TITLES =
  /^(summary|profile|experience|work experience|education|projects|skills|volunteering|activities|awards|certifications|languages|interests|publications|other)$/i;
const KEEP = /[\p{L}\p{N}+#%$&@\ufffd]/u;

/** Letters and digits only, with where each came from. Spaces, dashes and line breaks don't count as differences. */
function squash(text: string) {
  let letters = '';
  const from: number[] = [];
  const edges = new Set<number>([0]);
  let i = 0;
  let lower = false;
  for (const c of text) {
    if (lower && /\p{Lu}/u.test(c)) edges.add(letters.length); // "ScienceMay 2026": the gap was lost in the file.
    lower = /\p{Ll}/u.test(c);
    if (KEEP.test(c))
      for (const x of c.toLowerCase()) {
        letters += x;
        for (let k = 0; k < x.length; k++) from.push(i);
      }
    else edges.add(letters.length);
    i += c.length;
  }
  edges.add(letters.length);
  return { letters, from, edges };
}

export interface Comparison {
  /** In the new version, but not word for word in the original. */
  changed: string[];
  /** In the original, but nowhere in the new version. */
  leftOut: string[];
}
export function compareWords(markdown: string, original: string): Comparison {
  const r = parseResume(markdown);
  const pieces = [r.name, ...r.contact.split(' | ')];
  for (const s of r.sections) {
    pieces.push(s.title);
    for (const e of s.entries) pieces.push(...e.heading, ...e.lines.map((l) => l.text));
  }
  const { letters, from, edges } = squash(original);
  const used = new Uint8Array(letters.length);
  /** Whole words only, and a place that isn't taken yet when there is one. */
  const place = (text: string): boolean => {
    const want = squash(text).letters;
    if (!want) return true;
    let spot = -1;
    for (let at = letters.indexOf(want); at >= 0; at = letters.indexOf(want, at + 1)) {
      if (!edges.has(at) || !edges.has(at + want.length)) continue;
      spot = at;
      if (!used.subarray(at, at + want.length).includes(1)) break;
    }
    if (spot >= 0) used.fill(1, spot, spot + want.length);
    return spot >= 0;
  };
  // Longest first, so a short word doesn't take the place of the same word inside a sentence.
  const missing = new Set([...pieces].sort((a, b) => b.length - a.length).filter((p) => !place(p)));
  const changed = pieces.filter((p, i) => missing.has(p) && !USUAL_TITLES.test(p) && pieces.indexOf(p) === i);

  const leftOut: string[] = [];
  let lineStart = 0;
  for (const line of original.split('\n')) {
    let start = -1;
    let end = -1;
    for (let k = lowerBound(from, lineStart); k < from.length && from[k] < lineStart + line.length; k++)
      if (!used[k]) {
        if (start < 0) start = from[k];
        end = from[k];
      }
    // Page numbers belong to the old layout, not to you. Contact details move to the top, without their title.
    if (start >= 0 && !/^\W*page\s+\d+/i.test(line) && !CONTACT_TITLE.test(line.trim()))
      leftOut.push(line.slice(start - lineStart, end - lineStart + 1));
    lineStart += line.length + 1;
  }
  return { changed, leftOut };
}
function lowerBound(sorted: number[], x: number): number {
  let [lo, hi] = [0, sorted.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// ───────── without AI ─────────

const SECTION =
  /^(?:(?:professional |career |executive )?(?:summary|profile|objective)|about(?: me)?|(?:(?:work|professional|relevant|related|other|additional|research|teaching|leadership|volunteer|military|selected|academic|personal|technical|core|key) )*(?:experience|employment|education|projects?|skills|competencies|qualifications|coursework)|employment history|work history|(?:leadership|activities|volunteering|volunteer work|awards|honors|achievements|certifications?|certificates|licenses|languages|interests|hobbies|publications|training|references|extracurriculars?)(?: (?:and|&) \w+)*|(?:skills|education|experience|projects)(?: (?:and|&) \w+)+):?$/i;
const MONTH =
  '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|spring|summer|fall|autumn|winter)\\.?';
const DATE = `(?:(?:${MONTH}|\\d{1,2}/)\\s*)?(?:19|20)\\d\\d`;
const DATES = new RegExp(
  `[\\s,(|–—-]*((?:expected |graduated )?${DATE}(?:\\s*(?:-|–|—|to)\\s*(?:${DATE}|present|now|current))?)\\)?$`,
  'i',
);
const CONTACT =
  /@|https?:|www\.|\b[\w-]+\.(?:com|org|net|io|dev|me|co|edu)\b|(?:\d[\s().-]*){9,}|^[^.:]{2,40},\s*[A-Z]{2}(?:\s+\d{5})?$/;

/** A first draft from simple rules. It's rougher than Claude's, costs nothing and stays on this computer. */
export function layOutByRules(original: string): Draft {
  const lines = original.split('\n').map((l) => l.trim());
  const d: Draft = { name: '', contact: [], sections: [] };
  let section = null as Draft['sections'][number] | null;
  let entry = null as DraftEntry | null;
  let blank = false;
  let inContact = false;
  const longest = Math.max(...lines.map((l) => l.length));
  let previous = '';
  let wasBullet = false;
  const isSection = (l: string) =>
    l.length < 50 &&
    (SECTION.test(l) ||
      ((section !== null || inContact) &&
        /\p{Lu}{3}/u.test(l) &&
        l === l.toUpperCase() &&
        !/\d|,/.test(l) &&
        l.split(/\s+/).length < 5 &&
        blank));
  for (const l of lines) {
    if (!l) {
      blank = true;
      continue;
    }
    const bullet = /^•\s*|^[-*–]\s+/.test(l);
    const text = l.replace(/^•\s*|^[-*–]\s+/, '');
    const inSkills = /skill|language|competenc/i.test(section?.title ?? '');
    // A PDF can put a date or an email above the name. The date is left for the check to point out.
    if (!d.name && /^\W*$/.test(l.replace(DATES, ''))) continue;
    if (!bullet && CONTACT_TITLE.test(l)) {
      inContact = true;
      section = entry = null;
    } else if (!d.name && (/@|https?:|(?:\d[\s().-]*){9,}/.test(l) || (inContact && /\d/.test(l))))
      d.contact.push(...parts(l));
    else if (!d.name) d.name = text;
    else if (!bullet && isSection(l)) {
      inContact = false;
      d.sections.push((section = { title: l.replace(/:$/, ''), entries: [] }));
      entry = null;
    } else if (inContact && l.length < 100) d.contact.push(...parts(text));
    else if (!section && CONTACT.test(l) && l.length < 200)
      d.contact.push(
        ...l
          .split(/\t|\s[|•·]\s/)
          .map((x) => x.trim())
          .filter(Boolean),
      );
    else {
      inContact = false;
      if (!section) d.sections.push((section = { title: 'Summary', entries: [] }));
      const dates = !bullet && !inSkills && l.length < 160 ? l.match(DATES)?.[1] : undefined;
      const last = entry?.lines.at(-1);
      // The line above ran to the edge of the page, or this one starts mid-sentence.
      const continues =
        !bullet &&
        last &&
        !blank &&
        (/^[a-z(&]/.test(l) ||
          (previous.length + 1 + l.split(' ')[0].length > longest &&
            !/[.:]$/.test(previous) &&
            !/^[^:]{2,25}:/.test(l)));
      const alone = dates && !parts(l.replace(DATES, '')).length;
      if (
        alone &&
        last &&
        !wasBullet &&
        entry &&
        !(entry.heading.length && entry.lines.length === 1 && previous.length > 80)
      ) {
        entry.lines.pop(); // The line above was a heading, with its dates on a line of their own.
        section.entries.push((entry = { heading: [...parts(last.text), dates], lines: [] }));
      } else if (continues && !dates) last.text += /\p{L}-$/u.test(last.text) ? text : ` ${text}`;
      else if (dates && entry && !entry.lines.length && !entry.heading.some((x) => DATES.test(x))) {
        entry.heading.push(...parts(l.replace(DATES, '')), dates); // The dates sit on their own line, or with the job title.
      } else if (dates || (!bullet && l.includes('\t') && !inSkills))
        section.entries.push(
          (entry = { heading: [...parts(dates ? l.replace(DATES, '') : l), ...(dates ? [dates] : [])], lines: [] }),
        );
      else if (
        !bullet &&
        blank &&
        (!entry || entry.lines.length) &&
        !inSkills &&
        l.length < 90 &&
        !/[.]$/.test(l) &&
        !/summary|profile|objective|about/i.test(section.title)
      )
        section.entries.push((entry = { heading: parts(l), lines: [] }));
      else {
        if (!entry) section.entries.push((entry = { heading: [], lines: [] }));
        if (!bullet && !blank && entry.heading.length && !entry.lines.length && mayBeTitle(l, entry.heading))
          entry.heading.splice(DATES.test(entry.heading.at(-1)!) ? -1 : entry.heading.length, 0, ...parts(l));
        else
          entry.lines.push({
            bullet:
              bullet || inSkills || /experience|project|education|activit|leadership|volunteer/i.test(section.title),
            text,
          });
      }
    }
    previous = l;
    wasBullet = bullet;
    blank = false;
  }
  return cleanDraft(d);
}
/** A job title under its employer's name, rather than the first thing you did there. Not every PDF keeps its bullet marks. */
const mayBeTitle = (l: string, heading: string[]) =>
  heading.filter((x) => !DATES.test(x)).length < 2 &&
  l.length < 60 &&
  !/[.;:$%]|\d/.test(l) &&
  !/^(?!Registered|Certified|Licensed)\p{Lu}\p{Ll}+ed /u.test(l);
const parts = (l: string) =>
  l
    .split(/\t|\s*\|\s*/)
    .map((x) =>
      x
        .trim()
        .replace(/[,–—-]$/, '')
        .trim(),
    )
    .filter(Boolean);

// ───────── with Claude ─────────

export async function layOutWithClaude(original: string, settings: Settings): Promise<Draft> {
  const answer = await ask<unknown>({
    kind: 'layout',
    model: settings.models.resume,
    prompt: fillPrompt('resume-layout', { resume: untrusted(original, original.length) }),
    maxCostUsd: Math.min(settings.maxCostPerCallUsd, 0.5),
    timeoutMs: 4 * 60_000,
    about: { original },
  });
  const draft = cleanDraft(answer);
  if (!draft.name || !draft.sections.length)
    throw new Error("Claude's answer wasn't a complete résumé. Try again, or lay it out without AI.");
  return draft;
}

/** The draft as text, with what to look at. A draft that doesn't fit the layout is still shown, so it can be fixed by hand. */
export function checkedDraft(
  markdown: string,
  original: string,
): { markdown: string; problem: string | null } & Comparison {
  try {
    return { markdown, problem: null, ...compareWords(markdown, original) };
  } catch (e) {
    return { markdown, problem: (e as Error).message, changed: [], leftOut: [] };
  }
}
