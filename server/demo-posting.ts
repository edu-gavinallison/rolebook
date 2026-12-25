// The made-up postings in the demo. Each one says what the reason beside its role says, so the two can be compared.

type Kind = [title: RegExp, about: string, duties: string[]];
const KINDS: Kind[] = [
  [
    /customer success/i,
    'You will look after customers once they have signed up: find out where they get stuck, help put it right, and write the fix down so the next person finds it.',
    [
      'Talk to customers, and map each step where they get stuck',
      'Keep a weekly report in Excel of what customers ask',
    ],
  ],
  [
    /implementation/i,
    'You will set new customers up on our software and teach their staff to use it.',
    [
      'Learn how each customer works today, and plan the move with them',
      'Run training sessions, in person or by video',
    ],
  ],
  [
    /onboarding/i,
    'You will walk new customers through their first weeks with our software, until they can use it without us.',
    ['Teach new customers the product, one step at a time', 'Keep track in a spreadsheet of who needs a hand'],
  ],
  [
    /support/i,
    'You will answer customers who are stuck, find out what is really happening, and pass what you learn to the product team.',
    ['Answer about 40 requests a week by email and chat', 'Spot the problems that keep coming back'],
  ],
  [
    /operations/i,
    'You will keep the numbers and the daily work of the company in order, and help fix what slows people down.',
    ['Keep the weekly reports in Excel, and pull data with SQL', 'Map how work gets done, and suggest a better way'],
  ],
  [
    /./,
    'You will help the product team decide what to build next, by finding out what people do and what they need.',
    ['Pull data with basic SQL, and explain it in plain words', 'Interview people who use the product'],
  ],
];

/** What sets each posting apart, by the last part of its link: more about the job, and what else they ask for. */
const DETAILS: Record<string, { company?: string; place?: string; about?: string; asks?: string }> = {
  'harborline-software': { about: 'Most of the team started here straight from college, and we train you.' },
  'brightpath-health-tech': { about: 'Our customers are clinics. Expect to travel about 20% of the time.' },
  'cobalt-ridge': {
    about: 'This is a one-year training program for new graduates.',
    asks: 'Salesforce experience is a plus',
  },
  parcelwise: { about: 'We make software that shops use to track their deliveries.' },
  'fernway-apps': { about: 'You will be on site four days a week.' },
  'meridian-works': { about: 'You will spend six months in each of three teams.' },
  'saltmarsh-maps': { about: 'You will also keep our help pages current. The team works East Coast hours.' },
  'pinegate-security': { asks: 'Some experience with computer networks is preferred' },
  junewell: { about: 'About half of your day will be sales calls to new customers.' },
  // What the demo's "Search the web" finds.
  'willowmere-demo-customer-success-associate': {
    company: 'Willowmere',
    place: 'Denver, CO',
    about: 'Some days start at 6 in the morning.',
  },
  'willowmere-demo-implementation-specialist-clinics': {
    company: 'Willowmere',
    place: 'Remote (US)',
    about: 'Our customers are clinics.',
  },
  'pennant-hill-demo-product-analyst-new-graduate': {
    company: 'Pennant Hill',
    place: 'Austin, TX',
    about: 'This is a training program for recent graduates. The interview includes a short SQL test.',
  },
  'maplecrest-demo-onboarding-specialist': {
    company: 'Maplecrest',
    place: 'Denver, CO',
    about: 'Our customers are town offices that are moving from paper forms to software.',
  },
  // What the demo's "Check companies" finds.
  'harborline-demo-new': {
    company: 'Harborline Software',
    place: 'Denver, CO',
    about: 'You will stay with each customer for a month.',
  },
  'cobalt-demo-new': {
    company: 'Cobalt Ridge',
    place: 'Austin, TX',
    about: 'You will learn the reporting tool we use, on the job.',
  },
  'kestrel-demo-new': { company: 'Kestrel Systems', place: 'Austin, TX' },
  'mossgate-demo-new': {
    company: 'Mossgate Data',
    place: 'Denver, CO',
    about: 'Most of our new customers are moving over from spreadsheets.',
  },
  'elmstead-demo-new': {
    company: 'Elmstead Pay',
    place: 'Remote (US)',
    about: 'You will have a mentor for your first year. Some shifts are in the evening.',
  },
};

export function demoPosting(link: string, title: string, known: { company?: string; place?: string } = {}): string {
  const { company, place, about, asks }: { company: string; place: string; about?: string; asks?: string } = {
    company: 'A made-up employer',
    place: 'Denver, CO',
    ...known,
    ...DETAILS[link.split('/').at(-1)!],
  };
  const [, job, duties] = KINDS.find(([kind]) => kind.test(title))!;
  const list = (items: (string | undefined)[]) =>
    items
      .filter(Boolean)
      .map((i) => `• ${i}`)
      .join('\n');
  return `${title}
${company}, ${place}

About the job
${job}${about ? ` ${about}` : ''} This is an entry-level role with no coding, and training in your first three months.

What you'll do
${list([...duties, 'Write short guides that people can follow without help', "Check that a change worked, and say so when it didn't"])}

What we're looking for
${list(['A degree in any subject', 'Clear, well-organized writing, and comfort with asking questions', 'Some experience with spreadsheets or SQL', asks, 'Two references'])}

You would start within four weeks of an offer. Please attach an unofficial transcript.

This posting was made up for the Rolebook demo.`;
}
