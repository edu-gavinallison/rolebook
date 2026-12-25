// Fills the demo's board as if Alex Rivera (made up) had been searching for a month.
import { run } from './db.ts';
import { DEMO_REWRITES } from './demo-data.ts';
import { demoPosting } from './demo-posting.ts';
import { resumeLines, withChanges } from './resume/parse.ts';
import { checkDraft, type Kit } from './resume/kit.ts';
import { loadProfile } from './settings.ts';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000);
const date = (offset: number) => day(offset).toLocaleDateString('en-CA');
/** The next weekday from then, because nobody interviews on a Sunday. */
const weekday = (offset: number) => date(offset + ({ 0: 1, 6: 2 }[day(offset).getDay()] ?? 0));
const stamp = (daysAgo: number, hour = 12) => {
  const d = day(-daysAgo);
  d.setHours(hour, 5, 0, 0);
  return (d > new Date() ? new Date() : d).toISOString().slice(0, 19).replace('T', ' ');
};

type Seed = [
  company: string,
  title: string,
  place: string,
  stage: string,
  daysAgo: number,
  extra?: Record<string, string | number>,
];
const JOBS: Seed[] = [
  [
    'Harborline Software',
    'Customer Success Associate',
    'Denver, CO',
    'to_apply',
    0,
    {
      score: 96,
      salary: '$62,000–$70,000',
      fit: 'Finding out why customers get stuck and writing the fix down is the core of this job, as it was at your help desk. They train new graduates.',
    },
  ],
  [
    'Brightpath Health Tech',
    'Implementation Specialist',
    'Remote (US)',
    'new',
    0,
    {
      score: 91,
      salary: '$64,000',
      fit: 'You would set up clinics on new software and teach the staff, close to your guides and volunteer training. About 20% travel.',
    },
  ],
  [
    'Cobalt Ridge',
    'Product Analyst, New Graduate',
    'Austin, TX',
    'new',
    1,
    {
      score: 87,
      salary: '$68,000–$74,000',
      fit: 'They run a training year for new graduates and want basic SQL, which your course project shows. They mention Salesforce, which you have not used yet.',
    },
  ],
  [
    'Parcelwise',
    'Operations Analyst',
    'Austin, TX',
    'new',
    1,
    {
      score: 83,
      fit: 'They make delivery software, and you built a delivery tracker. Good match for your Excel and SQL. The posting gives no pay.',
    },
  ],
  [
    'Fernway Apps',
    'Onboarding Specialist',
    'Denver, CO',
    'new',
    2,
    {
      score: 80,
      salary: '$59,000',
      fit: 'Walking new customers through their first week is close to how you trained volunteers. On site four days a week.',
    },
  ],
  [
    'Quillstone',
    'Technical Support Specialist',
    'Denver, CO',
    'to_apply',
    3,
    { score: 85, next_step: 'Ask for a transcript', next_date: date(1), salary: '$63,500' },
  ],
  [
    'Lumenly',
    'Implementation Associate',
    'Remote (US)',
    'to_apply',
    4,
    { score: 78, next_step: 'Read the résumé once more, then apply', next_date: date(0) },
  ],
  [
    'Tidewater Cloud',
    'Customer Success Associate',
    'Austin, TX',
    'applied',
    9,
    { applied_on: date(-6), next_step: 'Follow up if there is no answer', next_date: weekday(2) },
  ],
  ['Orchard Labs', 'Technical Support Associate', 'Remote (US)', 'applied', 12, { applied_on: date(-10) }],
  [
    'Meridian Works',
    'Associate Product Manager, Rotation Program',
    'Austin, TX',
    'applied',
    15,
    { applied_on: date(-13) },
  ],
  ['Mossgate Data', 'Operations Associate', 'Denver, CO', 'applied', 16, { applied_on: date(-14) }],
  [
    'Kestrel Systems',
    'Implementation Specialist',
    'Austin, TX',
    'interviewing',
    21,
    { applied_on: date(-18), next_step: 'Second interview, 2:00 PM', next_date: weekday(3) },
  ],
  [
    'Granite Peak Analytics',
    'Product Analyst',
    'Denver, CO',
    'interviewing',
    24,
    { applied_on: date(-20), next_step: 'Send thank-you note', next_date: date(0) },
  ],
  ['Elmstead Pay', 'Onboarding Specialist', 'Denver, CO', 'rejected', 28, { applied_on: date(-26) }],
  ['Foxglove Travel', 'Customer Success Associate', 'Remote (US)', 'closed', 20],
  [
    'Saltmarsh Maps',
    'Customer Success Associate',
    'Remote (US)',
    'new',
    2,
    {
      score: 74,
      salary: '$58,000',
      fit: 'Mostly answering customers and keeping their help pages current. Good match for your guides, though the hours follow East Coast time.',
    },
  ],
  [
    'Pinegate Security',
    'Technical Support Specialist',
    'Austin, TX',
    'new',
    3,
    {
      score: 61,
      fit: 'The support work fits your help desk job. They prefer some networking experience, which your résumé does not show.',
    },
  ],
  [
    'Junewell',
    'Operations Analyst',
    'Denver, CO',
    'new',
    4,
    {
      score: 52,
      salary: '$55,000',
      fit: 'The Excel work fits. Half the job is phone sales, and you said you want to work with existing customers.',
    },
  ],
];

export function fillSampleBoard() {
  JOBS.forEach(([company, title, location, stage, daysAgo, extra = {}], i) => {
    const url = `https://example.com/jobs/${company.toLowerCase().replace(/[^a-z]+/g, '-')}`;
    const values = {
      company: `${company} (demo)`,
      title,
      location,
      stage,
      source: i % 3 === 2 ? 'company-check' : 'search',
      work_mode: location.startsWith('Remote') ? 'remote' : 'hybrid',
      url,
      posted_at: date(-daysAgo - 1),
      posting_text: demoPosting(url, title, { company, place: location }),
      live_status: stage === 'closed' ? 'closed' : 'live',
      live_note: stage === 'closed' ? 'The page is gone' : 'Open (demo)',
      live_checked_at: stamp(0, 6),
      created_at: stamp(daysAgo, 7),
      ...extra,
    };
    run(
      `INSERT INTO jobs(${Object.keys(values).join(', ')}) VALUES(${Object.keys(values)
        .map(() => '?')
        .join(', ')})`,
      ...Object.values(values),
    );
  });

  // One finished kit, made by the same code that checks real ones.
  const { resume, settings } = loadProfile();
  const { changes } = checkDraft(resume!, DEMO_REWRITES.good, settings.resume.neverSay);
  const before = new Map(resumeLines(resume!).map((l) => [l.id, l.text]));
  const kit: Kit = {
    resume: withChanges(resume!, changes),
    changes: Object.entries(changes).map(([id, after]) => ({ id, before: before.get(id)!, after })),
    putBack: [],
    coverLetter: null,
    builtAt: new Date().toISOString(),
    beforeYouApply: [
      'Attach an unofficial transcript',
      'Name two references',
      'Confirm you can start within four weeks of an offer',
    ],
    emphasis: 'Brought clear writing and organizing to the front of some lines, because the posting asks for both.',
  };
  for (const id of [1, 7]) run(`INSERT INTO kits(job_id, status, kit) VALUES(?, 'ready', ?)`, id, JSON.stringify(kit));

  const people: [number, string, string, string, string, string][] = [
    [
      7,
      'Elena Brennan',
      'Implementation Associate',
      'to_contact',
      'Went to the same school and has the same job title.',
      "Hi Elena, I saw we went to the same school. I'm applying for the Implementation Associate role at Lumenly. What does a normal week look like for you?",
    ],
    [
      7,
      'Samir Novak',
      'Recruiter',
      'to_contact',
      'Hires for the implementation team.',
      "Hi Samir, I'm applying for the Implementation Associate role at Lumenly. Is there anything you wish more applicants made clear?",
    ],
    [
      8,
      'Hana Whitaker',
      'Customer Success Associate',
      'contacted',
      'Works on the team in the posting.',
      'Hi Hana, I applied for the Customer Success Associate role at Tidewater. Which part of the job takes most of your week?',
    ],
    [
      12,
      'Theo Tanaka',
      'Implementation Lead',
      'replied',
      'Runs the team in the posting.',
      "Hi Theo, I'm interviewing for the Implementation Specialist role at Kestrel. What makes someone good at it?",
    ],
  ];
  for (const [job, name, title, status, why, note] of people)
    run(
      `INSERT INTO contacts(job_id, name, title, company, url, why, note, email_subject, email_draft, status) VALUES(?, ?, ?, (SELECT company FROM jobs WHERE id = ?), ?, ?, ?, ?, ?, ?)`,
      job,
      name,
      title,
      job,
      `https://example.com/people/${name.toLowerCase().replace(' ', '-')}`,
      `${why} Made up for the demo.`,
      note,
      `Question about the ${JOBS[job - 1][1]} role`,
      `${note.replace(/^(Hi \w+), /, "$1,\n\nI finished a psychology degree this year and work at my university's help desk. ")}\n\nThanks for reading,\nAlex`,
      status,
    );

  const companies: [string, number, number, number][] = [
    ['Harborline Software', 34, 2, 0],
    ['Cobalt Ridge', 58, 1, 1],
    ['Kestrel Systems', 21, 1, 21],
    ['Mossgate Data', 12, 0, 45],
    ['Elmstead Pay', 76, 0, 95],
  ];
  for (const [name, total, matching, quiet] of companies) {
    const id = name.toLowerCase().split(' ')[0];
    run(
      `INSERT INTO companies(name, key, careers_url, system, board, last_match_at, last_checked_at, last_result, open_total, open_matching) VALUES(?, ?, ?, 'greenhouse', ?, ?, ?, ?, ?, ?)`,
      `${name} (demo)`,
      `${name.toLowerCase()} demo`,
      `https://example.com/careers/${id}`,
      `${id}-demo`,
      stamp(quiet),
      stamp(0, 6),
      `${total} open, ${matching} match${matching === 1 ? '' : 'es'}`,
      total,
      matching,
    );
  }

  // Made-up costs for the card on the Setup screen.
  const costs: [kind: string, cost: number][] = [
    ['rank', 0.09],
    ['resume', 0.16],
    ['review', 0.09],
    ['outreach', 0.52],
  ];
  for (const [ago, share] of [
    [6, 1.1],
    [5, 0.8],
    [3, 1.2],
    [2, 0.9],
    [1, 1],
    [0, 0.6],
  ])
    for (const [kind, cost] of costs)
      run(
        'INSERT INTO runs(kind, model, cost_usd, created_at) VALUES(?, ?, ?, ?)',
        kind,
        'demo',
        cost * share,
        stamp(ago, 7),
      );
  run('INSERT INTO runs(kind, model, cost_usd, created_at) VALUES(?, ?, ?, ?)', 'search', 'demo', 0.2, stamp(4, 7));

  const events: [string, string, number, number][] = [
    ['outreach', 'Lumenly (demo): found 2 people and drafted messages', 1, 9],
    [
      'search',
      'Searched 2 angles: 17 postings found, 6 skipped (repeats, lists, too old, or seen before), 4 already closed, 2 not a fit, 5 added to your board',
      0,
      5,
    ],
    ['search', 'Read 201 openings at 5 companies: 2 new roles for you, 3 needed more experience', 0, 6],
    ['review', 'Harborline Software (demo): sent back 1 line', 0, 7],
    ['resume', 'Harborline Software (demo): résumé ready, 6 lines tailored', 0, 8],
  ];
  for (const [part, message, ago, hour] of events)
    run('INSERT INTO events(part, message, created_at) VALUES(?, ?, ?)', part, message, stamp(ago, hour));
}
