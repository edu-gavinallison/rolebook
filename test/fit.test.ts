import './setup.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { levelProblem, seniorTitle, wantedPlace, wantedTitle, yearsRequired } from '../server/jobs/fit.ts';
import { gist } from '../server/jobs/rank.ts';
import { DEFAULTS } from '../server/settings.ts';

test('senior titles are told apart from starting ones', () => {
  for (const t of [
    'Senior Analyst',
    'Sr. Accountant',
    'Engineering Manager',
    'Director, Sales',
    'Staff Software Engineer',
    'Head of People',
    'VP Finance',
    'Analyst III',
    'Team Lead',
    'Software Engineer, L5',
    'Principal Designer',
    'Senior Associate Product Manager',
  ])
    assert.ok(seniorTitle(t), t);
  for (const t of [
    'Business Analyst',
    'Marketing Coordinator',
    'Associate Product Manager',
    'Staff Accountant',
    'Assistant Store Manager',
    'Executive Assistant',
    'Assistant to the Director',
    'Lead Generation Associate',
    'Social Media Manager',
    'Software Engineer I',
    'Analyst, New Grad Leadership Program',
    'Management Trainee',
  ])
    assert.ok(!seniorTitle(t), t);
});

test('a number or a word like partner only counts when it names a level', () => {
  for (const t of [
    '24/7 Support Specialist',
    'Partner Success Associate',
    'Product Support Specialist (3 openings)',
    'Product Manager, Early Career',
    'Early Career Product Manager',
    'Partner Operations Coordinator',
  ])
    assert.ok(!seniorTitle(t), t);
  for (const t of [
    'Business Analyst 3',
    'Analyst 4 - Remote',
    'Support Specialist, Tier 3',
    'Partner',
    'Partner, Tax',
    'HR Business Partner',
    'Senior Analyst, Early Career',
    'Early Career Recruiting Manager',
  ])
    assert.ok(seniorTitle(t), t);
});

test('the years a posting insists on are found', () => {
  const cases: [string, number][] = [
    ['Requirements: 5+ years of experience in marketing.', 5],
    ['1-3 years of relevant work experience', 1],
    ['Minimum of three (3) years experience in a similar role', 3],
    ['0-2 years of experience', 0],
    ['We want someone with 6+ years of experience in buying.', 6],
    ["You have 5 years of experience, or 2 years with a master's degree", 2],
    ['7+ years experience preferred', 0],
    ['Our company has 20 years of experience helping families.', 0],
    ["Bachelor's degree required\n2+ years in customer success\n4+ years of experience managing budgets", 4],
    ['You must be at least 18 years old.', 0],
    ['Must be at least 18 years of age and able to work in a fast-paced environment.', 0],
    ['Must be 21 years or older to work in a warehouse.', 0],
    ['Must be 18 years old, with 3 years of experience in sales.', 3],
    ['Great benefits, vesting over four years.', 0],
  ];
  for (const [text, years] of cases) assert.equal(yearsRequired(text), years, text);
});

test('early-career filtering can be changed or switched off', () => {
  const f = DEFAULTS.filter;
  const text = 'You have 4+ years of experience.';
  assert.match(levelProblem('Analyst', text, f)!, /4 years/);
  assert.equal(levelProblem('Analyst', text, { ...f, maxYears: 5 }), null);
  assert.equal(levelProblem('Senior Analyst', text, { ...f, earlyCareer: false }), null);
  assert.match(levelProblem('Marketing Intern', null, f)!, /internship/);
  assert.equal(levelProblem('Marketing Intern', null, f, ['Marketing internship']), null);
});

test('a senior-sounding title you list yourself is let in, and nothing above it', () => {
  const f = DEFAULTS.filter;
  const roles = ['Product manager', 'Account manager', 'Solutions architect'];
  for (const t of ['Product Manager', 'Product Manager, Payments', 'Account Manager (Remote)', 'Solutions Architect'])
    assert.equal(levelProblem(t, null, f, roles), null, t);
  for (const t of ['Senior Product Manager', 'Product Manager, Staff', 'Product Manager III', 'Engineering Manager'])
    assert.ok(levelProblem(t, null, f, roles), t);
  assert.match(levelProblem('Product Manager', 'You have 7+ years of experience.', f, roles)!, /7 years/);
  assert.ok(levelProblem('Product Manager', null, f, ['Product analyst']));
});

test('a wish about something else does not hide the years a posting insists on', () => {
  const cases: [string, number][] = [
    ['7+ years of experience, ideally in fintech', 7],
    ['7+ years of experience, preferably in SaaS', 7],
    ['8+ years of experience (healthcare preferred)', 8],
    ['8+ years of experience, Salesforce preferred', 8],
    ['3+ years of experience required, 5+ preferred', 3],
    ['Experience with Excel preferred, 6+ years required', 6],
    ['eleven years of experience', 11],
    ['5+ YoE in sales', 5],
    ['5 years of experience, strongly preferred', 0],
    ['5 years of experience, which is a plus', 0],
    ['5 years of experience, preferred', 0],
    ['Ideally, 5 years of experience', 0],
    ['5 years of experience, ideally', 0],
    ['Preferred: 4 years of experience, Java a plus', 0],
    ['4 years of experience in sales or marketing preferred', 0],
  ];
  for (const [text, years] of cases) assert.equal(yearsRequired(text), years, text);
});

test('a role you want matches in any word order', () => {
  assert.ok(wantedTitle('Coordinator, Youth Programs', ['Program coordinator']));
  assert.ok(wantedTitle('Data Analyst I', ['Entry level data analyst']));
  assert.ok(wantedTitle('Sales Ops Associate', ['Operations analyst']), 'the same first job under another name');
  assert.ok(!wantedTitle('Sales Associate', ['Analyst']), 'one word on its own means that word');
  assert.ok(!wantedTitle('Program Director', ['Program coordinator']));
  assert.ok(!wantedTitle('Anything', ['Entry level']));
});

test('places match the way people write them', () => {
  const cases: [string | null, boolean, string[], boolean][] = [
    ['Columbus, Ohio, United States', false, ['Columbus, OH'], true],
    ['Columbus, GA', false, ['Columbus, OH'], false],
    ['Austin, TX; Columbus, OH', false, ['Columbus, OH'], true],
    ['NYC', false, ['New York, NY'], true],
    ['Remote - US', false, ['Remote (US)'], true],
    ['Remote - India', false, ['Remote (US)'], false],
    ['Remote, Canada', false, ['Remote', 'Toronto'], false],
    ['Toronto, ON', true, ['Remote', 'Toronto'], true],
    ['Denver, CO', true, ['Remote'], true],
    ['Denver, CO', false, ['Remote'], false],
    ['Denver, CO', false, ['United States'], true],
    ['Dallas, TX', false, ['Texas'], true],
    ['Dallas, TX', false, ['TX'], true],
    ['Fort Wayne, IN', false, ['United States'], true],
    ['Fort Wayne, IN', false, ['Indiana'], true],
    ['Indianapolis, IN 46204', false, ['IN'], true],
    ['Gary IN (Hybrid)', false, ['Indiana'], true],
    ['Bend, OR', false, ['United States'], true],
    ['Portland, OR', false, ['Oregon'], true],
    ['Bend, OR - Hybrid', false, ['OR'], true],
    ['Portland, OR', false, ['Portland, ME'], false],
    ['Portland, OR or Boise, ID', false, ['Idaho'], true],
    ['Austin or Dallas', false, ['Oregon'], false],
    ['REMOTE IN GERMANY', true, ['Remote (US)'], false],
    ['HYBRID IN BERLIN', false, ['Indiana'], false],
    ['Bangalore, IN', false, ['United States'], false],
    ['Pune, Maharashtra, IN', false, ['Indiana'], false],
    ['London, UK', false, ['United States'], false],
    ['London', false, ['London, UK'], true],
    ['Toronto, ON, CA', false, ['United States'], false],
    ['Albuquerque, New Mexico', false, ['United States'], true],
    ['São Paulo', true, ['Remote (US)'], false],
    ['Remote CAN', true, ['Remote (US)'], false],
    ['Remote South America', true, ['Remote (US)'], false],
    ['Boise, ID', true, ['Remote (US)'], true],
    ['Hybrid', false, ['Boston'], true],
    ['Poland- Warsaw | Hybrid', false, ['Chicago, IL', 'Remote (US)'], false],
    ['Chicago, IL | Hybrid', false, ['Chicago, IL'], true],
    ['-REMOTE, AU-', true, ['Remote (US)'], false],
    ['PHL Remote', true, ['Remote (US)'], false],
    ['Remote US', true, ['Remote (US)'], true],
    [null, false, ['Boston'], true],
    ['Remote', false, ['Boston'], false],
    ['Washington, DC', false, ['Washington, DC'], true],
    ['Anywhere', false, [], true],
  ];
  const wrong = cases
    .filter(([place, remote, wanted, yes]) => wantedPlace(place, remote, wanted) !== yes)
    .map(([place, , wanted]) => `${place} for ${wanted}`);
  assert.deepEqual(wrong, []);
});

test('the ranking step sees what a long posting asks for, wherever it is', () => {
  const filler = 'We are a friendly team that makes useful things. '.repeat(60);
  const short = gist(
    `${filler} Requirements: a degree in any subject. ${filler} You need 4 years of experience. ${filler}`,
  );
  assert.ok(short.length < 1700);
  assert.match(short, /a degree in any subject/);
  assert.match(short, /4 years of experience/);
});
