// The demo's canned answers. They have the same shape as real ones and go through the same checks, so the demo shows
// the real steps (including a line the review sends back) without an AI call.
import type { Ask } from './claude.ts';
import { DEMO_REWRITES, DEMO_SEARCH_ROWS } from '../demo-data.ts';

const wait = () => new Promise((r) => setTimeout(r, Number(process.env.ROLEBOOK_DEMO_DELAY_MS ?? 1200)));

export async function demoAnswer(a: Ask): Promise<unknown> {
  await wait();
  const x = a.about ?? {};
  if (a.kind === 'plan') return { angles: ['Hospitals and health systems', 'Banks and local government'].map((name) => ({ name, brief: `Coordinator openings at ${name.toLowerCase()}`, queries: [`${name} logistics coordinator entry level`] })) };
  if (a.kind === 'search') return { rows: DEMO_SEARCH_ROWS.filter((r) => r.angle === x.angle.name) };
  if (a.kind === 'rank') return { roles: x.rows.map((r: any, i: number) => ({ i, score: 88 - i * 4, fit: DEMO_SEARCH_ROWS.find((d) => d.title === r.title)?.fit ?? 'A close match for your level and the kind of work you want.' })) };
  if (a.kind === 'resume') {
    // The first draft overstates one line on purpose. The second one fixes it.
    const rewrites = x.round === 1 ? { ...DEMO_REWRITES.good, ...DEMO_REWRITES.overstated } : DEMO_REWRITES.good;
    return { rewrites, cover_letter: null, before_you_apply: ['Confirm you can start on the date in the posting', 'Attach an unofficial transcript if the form asks for one'], emphasis: 'Put clear writing and organizing first, because the posting asks for both.' };
  }
  if (a.kind === 'review') {
    const overstated = Object.values(DEMO_REWRITES.overstated);
    return {
      lines: Object.entries(x.changes).map(([id, text]) => (overstated.includes(text as string) ? { id, ok: false, problem: 'The original says you helped. "Led" claims more than that.' } : { id, ok: true, problem: null })),
      cover_letter: null,
      missed: ['The posting asks for two references'],
    };
  }
  const { company, title } = x.job;
  const person = (name: string, role: string, why: string, ask: string) => ({
    name, title: role, url: `https://example.com/people/${name.toLowerCase().replace(' ', '-')}`, why,
    note: `Hi ${name.split(' ')[0]}, I finished an economics degree this year and I'm looking at the ${title} role at ${company}. ${ask}`,
    subject: `Question about the ${title} role`,
    email: `Hi ${name.split(' ')[0]},\n\nI finished an economics degree this year, and I'm looking at the ${title} role at ${company}. ${ask}\n\nThanks for reading,\nAlex`,
  });
  return {
    people: [
      person('Maya Okafor', 'Logistics Coordinator', 'Went to the same school and works in a similar role. Made up for the demo.', 'What surprised you most in your first year there?'),
      person('Jordan Lindqvist', 'Senior Coordinator', 'On the team the posting describes. Made up for the demo.', 'Which part of the job takes most of your week?'),
      person('Priya Ramos', 'Recruiter', 'Hires for this group. Made up for the demo.', 'Is there anything you wish more applicants made clear?'),
    ],
  };
}
