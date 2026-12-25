// The demo's canned answers. They have the same shape as real ones and go through the same checks, so the demo shows
// the real steps (including a line the review sends back) without an AI call.
import type { Ask } from './claude.ts';
import { DEMO_BOARD_ROLES, DEMO_RESUME_TEXT, DEMO_REWRITES, DEMO_SEARCH_ROWS } from '../demo-data.ts';
import { layOutByRules } from '../resume/layout.ts';

const wait = () => new Promise((r) => setTimeout(r, Number(process.env.ROLEBOOK_DEMO_DELAY_MS ?? 1200)));

const demoFit = (r: { company: string; title: string }) =>
  DEMO_SEARCH_ROWS.find((d) => d.company === r.company && d.title === r.title)?.fit ??
  Object.entries(DEMO_BOARD_ROLES).find(
    ([board, [title]]) => title === r.title && r.company.toLowerCase().startsWith(board.replace('-demo', '')),
  )?.[1][2];

/** Sorts Alex's résumé, and leaves its last line out on purpose, so the check has something to catch. Any other text gets the simple rules. */
function demoLayout(original: string) {
  return layOutByRules(
    original === DEMO_RESUME_TEXT ? original.replace('References available on request', '') : original,
  );
}

export async function demoAnswer(a: Ask): Promise<unknown> {
  await wait();
  const x = a.about ?? {};
  if (a.kind === 'layout') return demoLayout(x.original);
  if (a.kind === 'plan')
    return {
      angles: ['Health software companies', 'Finance and government software'].map((name) => ({
        name,
        brief: `Entry-level openings at ${name.toLowerCase()}`,
        queries: [`${name} customer success entry level`],
      })),
    };
  if (a.kind === 'search') return { rows: DEMO_SEARCH_ROWS.filter((r) => r.angle === x.angle.name) };
  if (a.kind === 'rank')
    return {
      roles: x.rows.map((r: any, i: number) => ({
        i,
        score: 88 - i * 4,
        fit: demoFit(r) ?? 'A close match for your level and the kind of work you want.',
      })),
    };
  if (a.kind === 'resume') {
    // The first draft overstates one line on purpose. The second one fixes it.
    const rewrites = x.round === 1 ? { ...DEMO_REWRITES.good, ...DEMO_REWRITES.overstated } : DEMO_REWRITES.good;
    return {
      rewrites,
      cover_letter: null,
      before_you_apply: [
        'Confirm you can start on the date in the posting',
        'Attach an unofficial transcript if the form asks for one',
      ],
      emphasis: 'Put clear writing and organizing first, because the posting asks for both.',
    };
  }
  if (a.kind === 'review') {
    const overstated = Object.values(DEMO_REWRITES.overstated);
    return {
      lines: Object.entries(x.changes).map(([id, text]) =>
        overstated.includes(text as string)
          ? { id, ok: false, problem: 'The original says you helped. "Led" claims more than that.' }
          : { id, ok: true, problem: null },
      ),
      cover_letter: null,
      missed: ['The posting asks for two references'],
    };
  }
  const { company, title } = x.job;
  const person = (name: string, role: string, why: string, ask: string) => ({
    name,
    title: role,
    url: `https://example.com/people/${name.toLowerCase().replace(' ', '-')}`,
    why,
    note: `Hi ${name.split(' ')[0]}, I finished a psychology degree this year and I'm looking at the ${title} role at ${company}. ${ask}`,
    subject: `Question about the ${title} role`,
    email: `Hi ${name.split(' ')[0]},\n\nI finished a psychology degree this year, and I'm looking at the ${title} role at ${company}. ${ask}\n\nThanks for reading,\nAlex`,
  });
  return {
    people: [
      person(
        'Maya Okafor',
        'Customer Success Associate',
        'Went to the same school and works in a similar role. Made up for the demo.',
        'What surprised you most in your first year there?',
      ),
      person(
        'Jordan Lindqvist',
        'Senior Implementation Specialist',
        'On the team the posting describes. Made up for the demo.',
        'Which part of the job takes most of your week?',
      ),
      person(
        'Priya Ramos',
        'Recruiter',
        'Hires for this group. Made up for the demo.',
        'Is there anything you wish more applicants made clear?',
      ),
    ],
  };
}
