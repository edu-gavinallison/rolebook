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
      before_you_apply: ['Confirm you can start within four weeks of an offer', 'Attach an unofficial transcript'],
      emphasis: 'Brought clear writing and organizing to the front of some lines, because the posting asks for both.',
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
  return { people: demoPeople(x.job) };
}

/** Made-up people: someone who does the job, someone on the team and a recruiter. Each employer gets three of its own, and the first three are Harborline's, as in the video. */
const PEOPLE = [
  ['Maya Okafor', 'Jordan Lindqvist', 'Priya Ramos'],
  ['Tomas Whitlock', 'Imani Castellane', 'Greta Osei'],
  ['Lena Marchetti', 'Dev Halloran', 'Rosa Tynes'],
  ['Caleb Nakashiro', 'Winnie Abara', 'Oscar Fenwright'],
  ['Hana Brightwell', 'Mateo Kessling', 'Nadia Plum'],
  ['Felix Adeyemi-Ross', 'Sunniva Pike', 'Arlo Benavente'],
];
const ASKS = [
  [
    'What surprised you most in your first year there?',
    'Which part of the job takes most of your week?',
    'Is there anything you wish more applicants made clear?',
  ],
  [
    'What helped you most when you were new?',
    'What does a good first month look like on your team?',
    'Which part of the posting matters most to the team?',
  ],
  [
    'What do you know now that you wish you had asked before you started?',
    'What does your team still find hard?',
    'Do you talk with people who are fresh out of college?',
  ],
];
const met = new Map([['Harborline Software', 0]]);
function demoPeople({ company, title }: { company: string; title: string }) {
  const employer = company.replace(/ \(demo\)$/, '');
  if (!met.has(employer)) met.set(employer, met.size);
  const turn = met.get(employer)!;
  const round = Math.floor(turn / PEOPLE.length);
  // After everyone has had a turn, the same first names come back with other surnames.
  const surnames = PEOPLE[(turn + round) % PEOPLE.length];
  const names = PEOPLE[turn % PEOPLE.length].map((name, i) => `${name.split(' ')[0]} ${surnames[i].split(' ')[1]}`);
  const asks = ASKS[turn % ASKS.length];
  const trade = title.split(/\s*[(,–]/)[0];
  const roles = [
    [trade, 'Went to the same school and works in a similar role. Made up for the demo.'],
    [
      turn ? `Senior ${trade}` : 'Senior Implementation Specialist',
      'On the team the posting describes. Made up for the demo.',
    ],
    ['Recruiter', 'Hires for this group. Made up for the demo.'],
  ];
  return names.map((name, i) => {
    const first = name.split(' ')[0];
    const opening = `I finished a psychology degree this year and I'm looking at the ${title} role at ${employer}. ${asks[i]}`;
    return {
      name,
      title: roles[i][0],
      url: `https://example.com/people/${name.toLowerCase().replace(' ', '-')}`,
      why: roles[i][1],
      note: `Hi ${first}, ${opening}`,
      subject: `Question about the ${title} role`,
      email: `Hi ${first},\n\n${opening}\n\nThanks for reading,\nAlex`,
    };
  });
}
