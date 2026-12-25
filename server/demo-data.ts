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
  overstated: {
    'experience.1.2': "Led the team's move from paper ticket reports to a shared spreadsheet with weekly charts",
  } as Record<string, string>,
};

const row = (angle: string, company: string, title: string, location: string, salary: string | null, fit: string) => ({
  angle,
  company,
  title,
  location,
  salary,
  fit,
  work_mode: /remote/i.test(location) ? 'remote' : 'hybrid',
  posted_at: '2 days ago',
  url: `https://example.com/jobs/${`${company} ${title}`.toLowerCase().replace(/[^a-z]+/g, '-')}`,
});
/** What "Search the web" finds in the demo. */
export const DEMO_SEARCH_ROWS = [
  row(
    'Health software companies',
    'Willowmere (demo)',
    'Customer Success Associate',
    'Denver, CO',
    '$61,000–$68,000',
    'They want someone who can interview customers and map a process, which you did at the help desk. Some early starts.',
  ),
  row(
    'Health software companies',
    'Willowmere (demo)',
    'Implementation Specialist, Clinics',
    'Remote (US)',
    null,
    'Entry level, and the guides they need are like the ones you wrote. The posting gives no pay.',
  ),
  row(
    'Finance and government software',
    'Pennant Hill (demo)',
    'Product Analyst, New Graduate',
    'Austin, TX',
    '$66,000',
    'A training program for recent graduates. Expect a SQL test.',
  ),
  row(
    'Finance and government software',
    'Maplecrest (demo)',
    'Onboarding Specialist',
    'Denver, CO',
    '$58,400',
    'They help town offices move from paper forms to software, and you have helped with that kind of change before.',
  ),
];

/** The new role each pretend job board has, by its board name in demo-seed.ts: title, place, fit. */
export const DEMO_BOARD_ROLES: Record<string, [string, string, string]> = {
  'harborline-demo': [
    'Onboarding Specialist',
    'Denver, CO',
    'You would teach new customers the product in their first month. You already trained 6 volunteers and wrote the guides.',
  ],
  'cobalt-demo': [
    'Operations Analyst',
    'Austin, TX',
    'Weekly reports in SQL and Excel, which you have used. They expect you to learn their reporting tool.',
  ],
  'kestrel-demo': [
    'Technical Support Specialist',
    'Austin, TX',
    'You answered 40 requests a week at the help desk, and this team does the same for software customers.',
  ],
  'mossgate-demo': [
    'Implementation Associate',
    'Denver, CO',
    'Moving customers from spreadsheets to their product is close to the move from paper forms you helped with.',
  ],
  'elmstead-demo': [
    'Customer Success Associate',
    'Remote (US)',
    'A first-job role with a mentor. Some evening shifts, so check that suits you.',
  ],
};

/** Pretend job boards for "Check companies" in the demo. */
export const demoBoards: GetJson = async (url) => {
  await new Promise((r) => setTimeout(r, 300));
  const board = url.match(/boards\/([\w-]+)\/jobs/)?.[1] ?? 'demo';
  const [title, name] = DEMO_BOARD_ROLES[board] ?? ['Technical Support Specialist', 'Austin, TX'];
  return {
    status: 200,
    json: {
      jobs: [
        {
          title,
          absolute_url: `https://example.com/jobs/${board}-new`,
          location: { name },
          first_published: new Date().toISOString(),
        },
        {
          title: 'Senior Director of Sales',
          absolute_url: `https://example.com/jobs/${board}-sales`,
          location: { name },
          first_published: new Date().toISOString(),
        },
      ],
    },
  };
};

/** Alex's résumé as it comes out of a PDF: broken lines, tabs before dates, and a last line that needs a home. */
export const DEMO_RESUME_TEXT = `Alex Rivera
Denver, CO | alex.rivera@example.com | example.com/alex

SUMMARY
Organizer who turns messy requests into clear steps, and checks that the fix worked.

EDUCATION
Lakeview State University (made up) | B.A. in Psychology | Denver, CO\tMay 2026

EXPERIENCE
University Help Desk | Support Assistant | Denver, CO\tAug 2025 – Present
• Answered about 40 support requests a week and wrote up the 12 most common fixes as
short guides
• Helped the team move its ticket reports from paper forms to a shared spreadsheet with
weekly charts
• Interviewed 9 staff members about slow requests and mapped the steps that caused the
delays

Riverside Food Bank | Operations Volunteer | Denver, CO\tJan 2024 – May 2025
• Built an Excel sheet that tracks deliveries from 14 partner stores and flags the late ones
• Trained 6 new volunteers on the sign-in and sorting process

PROJECTS
Course Planner | Class project\tJan 2026 – Apr 2026
• Wrote SQL queries and a small Python script that find schedule clashes in a sample of
300 courses
• Presented the results to a panel of 3 instructors and answered their questions

SKILLS
Tools: Excel, SQL, Python, Google Sheets, Jira
Strengths: Planning, Interviewing, Writing guides, Presenting

References available on request`;
