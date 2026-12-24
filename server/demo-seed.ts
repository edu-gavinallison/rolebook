// Fills the demo's board as if Alex Rivera (made up) had been searching for a month.
import { run } from './db.ts';
import { DEMO_REWRITES } from './demo-data.ts';
import { resumeLines, withChanges } from './resume/parse.ts';
import { checkDraft, type Kit } from './resume/kit.ts';
import { loadProfile } from './settings.ts';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000);
const date = (offset: number) => day(offset).toLocaleDateString('en-CA');
const stamp = (daysAgo: number, hour = 12) => {
  const d = day(-daysAgo);
  d.setHours(hour, 5, 0, 0);
  return (d > new Date() ? new Date() : d).toISOString().slice(0, 19).replace('T', ' ');
};

const posting = (company: string, title: string, place: string) => `${title}
${company}, ${place}

About the job
You will work with teams across the company to find out why everyday tasks take too long, write down how the work is really done, and help put a better way in place. This is an entry-level role, with training in your first three months.

What you'll do
• Talk to the people who do the work, and map each step
• Keep reports in Excel and pull data with SQL
• Write short guides that people can follow without help
• Check that a change worked, and say so when it didn't

What we're looking for
• A degree in any subject
• Clear writing, and comfort with asking questions
• Some experience with spreadsheets or SQL
• Two references

Please attach an unofficial transcript. This posting was made up for the Rolebook demo.`;

type Seed = [company: string, title: string, place: string, stage: string, daysAgo: number, extra?: Record<string, string | number>];
const JOBS: Seed[] = [
  ['Harborline Freight', 'Logistics Coordinator', 'Columbus, OH', 'new', 0, { rank: 1, salary: '$62,000–$70,000', fit: 'Finding out why shipments run late is the core of this job, close to the delivery tracker you built. They train new graduates.' }],
  ['Brightpath Clinics', 'Training Coordinator', 'Remote (US)', 'new', 0, { rank: 2, salary: '$60,000', fit: 'You would teach clinics a new system, close to your guides and volunteer training. About 20% travel.' }],
  ['Cobalt Ridge', 'Program Coordinator, New Graduate', 'Chicago, IL', 'new', 1, { rank: 3, salary: '$68,000–$74,000', fit: 'They run a training year for new graduates. They mention Salesforce, which you have not used yet.' }],
  ['Parcelwise', 'Junior Logistics Coordinator', 'Chicago, IL', 'new', 1, { rank: 4, fit: 'Good match for your Excel and SQL work. The posting gives no pay.' }],
  ['Fernway Foods', 'Supply Coordinator', 'Columbus, OH', 'new', 2, { rank: 5, salary: '$59,000', fit: 'The delivery tracker you built is very close to what they need. On site four days a week.' }],
  ['Quillstone Insurance', 'Claims Coordinator', 'Columbus, OH', 'to_apply', 3, { rank: 6, next_step: 'Ask for a transcript', next_date: date(1), salary: '$63,500' }],
  ['Lumenly', 'Training Coordinator', 'Remote (US)', 'to_apply', 4, { rank: 7, next_step: 'Read the résumé once more, then apply', next_date: date(0) }],
  ['Tidewater Credit Union', 'Program Coordinator I', 'Chicago, IL', 'applied', 9, { applied_on: date(-6), next_step: 'Follow up if there is no answer', next_date: date(2) }],
  ['Orchard Labs', 'Logistics Assistant', 'Remote (US)', 'applied', 12, { applied_on: date(-10) }],
  ['Meridian Works', 'Coordinator, Rotation Program', 'Chicago, IL', 'applied', 15, { applied_on: date(-13) }],
  ['Copperleaf Energy', 'Field Office Coordinator', 'Columbus, OH', 'applied', 16, { applied_on: date(-14) }],
  ['Kestrel Systems', 'Training Coordinator', 'Chicago, IL', 'interviewing', 21, { applied_on: date(-18), next_step: 'Second interview, 2:00 PM', next_date: date(3) }],
  ['Granite Peak Advisory', 'Events Coordinator', 'Columbus, OH', 'interviewing', 24, { applied_on: date(-20), next_step: 'Send thank-you note', next_date: date(0) }],
  ['Elmstead Bank', 'Logistics Coordinator', 'Columbus, OH', 'rejected', 28, { applied_on: date(-26) }],
  ['Foxglove Travel', 'Junior Coordinator', 'Remote (US)', 'closed', 20],
];

export function fillSampleBoard() {
  JOBS.forEach(([company, title, location, stage, daysAgo, extra = {}], i) => {
    const values = {
      company: `${company} (demo)`, title, location, stage, source: i % 3 === 2 ? 'company-check' : 'search', work_mode: location.startsWith('Remote') ? 'remote' : 'hybrid',
      url: `https://example.com/jobs/${company.toLowerCase().replace(/[^a-z]+/g, '-')}`, posted_at: date(-daysAgo - 1), posting_text: posting(company, title, location),
      live_status: stage === 'closed' ? 'closed' : 'live', live_note: stage === 'closed' ? 'The page is gone' : 'Open (demo)', live_checked_at: stamp(0, 6), created_at: stamp(daysAgo, 7), ...extra,
    };
    run(`INSERT INTO jobs(${Object.keys(values).join(', ')}) VALUES(${Object.keys(values).map(() => '?').join(', ')})`, ...Object.values(values));
  });

  // One finished kit, made by the same code that checks real ones.
  const { resume, settings } = loadProfile();
  const { changes } = checkDraft(resume!, DEMO_REWRITES.good, settings.resume.neverSay);
  const before = new Map(resumeLines(resume!).map((l) => [l.id, l.text]));
  const kit: Kit = {
    resume: withChanges(resume!, changes),
    changes: Object.entries(changes).map(([id, after]) => ({ id, before: before.get(id)!, after })),
    putBack: [], coverLetter: null, builtAt: new Date().toISOString(),
    beforeYouApply: ['Attach an unofficial transcript', 'Name two references', 'Confirm you can start on the date in the posting'],
    emphasis: 'Put clear writing and organizing first, because the posting asks for both.',
  };
  for (const id of [1, 7]) run(`INSERT INTO kits(job_id, status, kit) VALUES(?, 'ready', ?)`, id, JSON.stringify(kit));

  const people: [number, string, string, string, string, string][] = [
    [7, 'Elena Brennan', 'Training Coordinator', 'to_contact', 'Went to the same school and has the same job title.', 'Hi Elena, I saw we went to the same school. I\'m applying for the Training Coordinator role at Lumenly. What does a normal week look like for you?'],
    [7, 'Samir Novak', 'Recruiter', 'to_contact', 'Hires for the training team.', 'Hi Samir, I\'m applying for the Training Coordinator role at Lumenly. Is there anything you wish more applicants made clear?'],
    [8, 'Hana Whitaker', 'Program Coordinator', 'contacted', 'Works on the team in the posting.', 'Hi Hana, I applied for the Program Coordinator role at Tidewater. Which part of the job takes most of your week?'],
    [12, 'Theo Tanaka', 'Training Lead', 'replied', 'Runs the team in the posting.', 'Hi Theo, I\'m interviewing for the Training Coordinator role at Kestrel. What makes someone good at it?'],
  ];
  for (const [job, name, title, status, why, note] of people)
    run(`INSERT INTO contacts(job_id, name, title, company, url, why, note, status) VALUES(?, ?, ?, (SELECT company FROM jobs WHERE id = ?), ?, ?, ?, ?)`, job, name, title, job, `https://example.com/people/${name.toLowerCase().replace(' ', '-')}`, `${why} Made up for the demo.`, note, status);

  const companies: [string, number, number, number][] = [['Harborline Freight', 34, 2, 0], ['Cobalt Ridge', 58, 1, 1], ['Kestrel Systems', 21, 1, 21], ['Copperleaf Energy', 12, 0, 45], ['Elmstead Bank', 76, 0, 95]];
  for (const [name, total, matching, quiet] of companies) {
    const id = name.toLowerCase().split(' ')[0];
    run(`INSERT INTO companies(name, key, careers_url, system, board, last_match_at, last_checked_at, last_result, open_total, open_matching) VALUES(?, ?, ?, 'greenhouse', ?, ?, ?, ?, ?, ?)`,
      `${name} (demo)`, `${name.toLowerCase()} demo`, `https://example.com/careers/${id}`, `${id}-demo`, stamp(quiet), stamp(0, 6), `${total} open, ${matching} match${matching === 1 ? '' : 'es'}`, total, matching);
  }

  const events: [string, string, number, number][] = [
    ['outreach', 'Lumenly (demo): found 2 people and drafted notes', 1, 9],
    ['search', 'Searched 2 angles: 17 postings found, 6 skipped (repeats, lists, or too old), 4 already closed, 5 added to your board', 0, 5],
    ['search', 'Read 5 company job boards: 2 new roles', 0, 6],
    ['review', 'Harborline Freight (demo): sent back 1 line', 0, 7],
    ['resume', 'Harborline Freight (demo): résumé ready, 6 lines tailored', 0, 8],
  ];
  for (const [part, message, ago, hour] of events) run('INSERT INTO events(part, message, created_at) VALUES(?, ?, ?)', part, message, stamp(ago, hour));
}
