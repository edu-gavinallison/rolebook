// resume.md → a structured résumé in which every line has a stable ID. docs/configuration.md describes the layout.
export interface Line {
  id: string;
  kind: 'bullet' | 'text' | 'skills';
  text: string;
  /** Skills lines only: "Tools: Excel, SQL" → label "Tools", items ["Excel", "SQL"]. */
  label?: string;
  items?: string[];
}
export interface Entry {
  /** The parts of "### Company | Title | Place | Dates". */
  heading: string[];
  lines: Line[];
}
export interface Section {
  title: string;
  entries: Entry[];
}
export interface Resume {
  name: string;
  contact: string;
  sections: Section[];
}

/** Markdown marks for bold, italics, code and links, reduced to their text. */
const plain = (s: string) =>
  s
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/(\*\*|__|`)(.+?)\1/g, '$2')
    .replace(/(^|\W)[*_](\S(?:.*?\S)?)[*_](?=\W|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
/** A section that holds contact details, under the names people give it. */
export const CONTACT_TITLE =
  /^(?:(?:my |personal )?contact(?: (?:me|info|information|details|data))?|personal (?:info|information|details|data)|get in touch|address):?$/i;
export const slug = (s: string, most = 24) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, most) || 'section';

export function parseResume(md: string): Resume {
  const out: Resume = { name: '', contact: '', sections: [] };
  let section: Section | undefined;
  let entry: Entry | undefined;
  /** Section title → the start of its lines' IDs. Two long titles that begin alike get different ones. */
  const starts = new Map<string, string>();
  const startOf = (title: string) => {
    const full = slug(title, 200);
    if (!starts.has(full)) {
      const short = slug(title);
      const twins = [...starts.values()].filter((v) => v === short || v.startsWith(`${short}~`)).length;
      starts.set(full, twins ? `${short}~${twins + 1}` : short);
    }
    return starts.get(full)!;
  };
  for (const raw of md.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const [, marks, rest] = line.match(/^(#{1,3})\s+(.*)$/) ?? [];
    if (marks === '#') out.name = plain(rest);
    else if (marks === '##') {
      entry = undefined;
      // Contact details belong at the top, wherever they were written: that part is never sent to Claude for a job.
      section = CONTACT_TITLE.test(plain(rest)) ? undefined : { title: plain(rest), entries: [] };
      if (section) out.sections.push(section);
    } else if (!section)
      out.contact = [out.contact, plain(line.replace(/^(?:#{3}|[-*•])\s+/, ''))].filter(Boolean).join(' | ');
    else if (marks === '###') {
      entry = { heading: rest.split('|').map(plain).filter(Boolean), lines: [] };
      section.entries.push(entry);
    } else {
      if (!entry) section.entries.push((entry = { heading: [], lines: [] }));
      const text = plain(line.replace(/^[-*•]\s+/, ''));
      if (!text) continue;
      const id = `${startOf(section.title)}.${section.entries.length}.${entry.lines.length + 1}`;
      const skills = /skill/i.test(section.title) ? text.match(/^([^:]{1,40}):\s*(.+)$/) : null;
      if (skills)
        entry.lines.push({
          id,
          kind: 'skills',
          text,
          label: skills[1],
          items: skills[2]
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        });
      else entry.lines.push({ id, kind: /^[-*•]\s/.test(line) ? 'bullet' : 'text', text });
    }
  }
  if (!out.name) throw new Error('resume.md needs your name on a line that starts with "# ".');
  if (!out.sections.some((s) => s.entries.some((e) => e.lines.length)))
    throw new Error('resume.md has no lines to work with. Add sections ("## Experience") with bullets ("- …").');
  // Two sections with the same name would share IDs, and a rewrite could land on the wrong line.
  const ids = resumeLines(out).map((l) => l.id);
  if (new Set(ids).size !== ids.length)
    throw new Error('resume.md has two sections with the same name. Give each one its own title.');
  return out;
}

export const resumeLines = (r: Resume): Line[] => r.sections.flatMap((s) => s.entries.flatMap((e) => e.lines));

/** Lines with an email address, a phone number, a LinkedIn profile or your name in them. They stay as you wrote them. */
const PERSONAL = /\S@\S+\.\S|linkedin\.com\/in\/|(?:\d[\s().-]*){9,}/i;
export const linesForClaude = (r: Resume): Line[] =>
  resumeLines(r).filter(
    (l) => !PERSONAL.test(l.text) && !(/\s/.test(r.name) && l.text.toLowerCase().includes(r.name.toLowerCase())),
  );

/** A copy with some lines replaced, by ID. */
export function withChanges(r: Resume, changes: Record<string, string>): Resume {
  const copy = structuredClone(r);
  for (const l of resumeLines(copy)) if (Object.hasOwn(changes, l.id)) l.text = changes[l.id];
  return copy;
}
