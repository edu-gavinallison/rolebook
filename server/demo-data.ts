// Made-up data for the demo. Every company, person, posting and number here is invented, and links go to example.com.
import { fillSampleBoard } from './demo-seed.ts';
import type { GetJson } from './jobs/boards.ts';

export { fillSampleBoard };

/** Rewrites for Alex Rivera's example résumé, by line ID. */
export const DEMO_REWRITES = {
  good: {
    'experience.1.1': 'Wrote short guides to the 12 most common fixes while answering about 40 requests a week',
    'experience.1.2': "Helped move the team's ticket reports from paper to a shared spreadsheet with weekly charts",
    'experience.1.3': 'Mapped the steps that slowed requests down, based on interviews with 9 staff members',
    'experience.2.1': 'Built an Excel tracker for deliveries from 14 partner stores that flags the late ones',
    'skills.1.1': 'SQL, Excel, Python, Jira, Google Sheets',
    'skills.1.2': 'Planning, Writing guides, Interviewing, Presenting',
  } as Record<string, string>,
  overstated: { 'experience.1.2': "Led the team's move from paper ticket reports to a shared spreadsheet with weekly charts" } as Record<string, string>,
};

const row = (angle: string, company: string, title: string, location: string, salary: string | null, fit: string) => ({
  angle, company, title, location, salary, fit, work_mode: /remote/i.test(location) ? 'remote' : 'hybrid', posted_at: '2 days ago',
  url: `https://example.com/jobs/${`${company} ${title}`.toLowerCase().replace(/[^a-z]+/g, '-')}`,
});
/** What "Search the web" finds in the demo. */
export const DEMO_SEARCH_ROWS = [
  row('Hospitals and health systems', 'Willowmere Health (demo)', 'Patient Scheduling Coordinator', 'Columbus, OH', '$61,000–$68,000', 'They want someone who can interview staff and map a process, which you did at the help desk. Some early starts.'),
  row('Hospitals and health systems', 'Willowmere Health (demo)', 'Training Coordinator, Clinics', 'Remote (US)', null, 'Entry level, and the guides they need are like the ones you wrote. The posting gives no pay.'),
  row('Banks and local government', 'Pennant Hill Bank (demo)', 'Program Coordinator, New Graduate', 'Chicago, IL', '$66,000', 'A training program for recent graduates. Expect a SQL test.'),
  row('Banks and local government', 'Maple County (demo)', 'Permit Office Coordinator', 'Columbus, OH', '$58,400', 'Replacing paper forms is most of this job, and you have done it before. The process is slow: allow two months.'),
];

/** Pretend job boards for "Check companies" in the demo. */
export const demoBoards: GetJson = async (url) => {
  await new Promise((r) => setTimeout(r, 300));
  const board = url.match(/boards\/([\w-]+)\/jobs/)?.[1] ?? 'demo';
  return { status: 200, json: { jobs: [
    { title: 'Training Coordinator, Customer Support', absolute_url: `https://example.com/jobs/${board}-support`, location: { name: 'Chicago, IL' }, first_published: new Date().toISOString() },
    { title: 'Senior Director of Sales', absolute_url: `https://example.com/jobs/${board}-sales`, location: { name: 'Chicago, IL' }, first_published: new Date().toISOString() },
  ] } };
};
