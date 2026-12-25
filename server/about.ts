// A few questions that make a first about.md. The draft is your own words under headings: no AI, and nothing added.
export const QUESTIONS = [
  {
    id: 'now',
    part: 'About me',
    lead: '',
    ask: 'What did you study or do most recently, and what are you doing now?',
    hint: 'Psychology graduate, May 2026. Working part time at the university help desk while I look.',
  },
  {
    id: 'enjoy',
    part: 'About me',
    lead: 'Work I enjoy',
    ask: 'What kind of work do you enjoy?',
    hint: 'Talking to people about a problem, mapping it out, then fixing it.',
  },
  {
    id: 'proud',
    part: 'About me',
    lead: 'What I am proudest of',
    ask: 'What are you proudest of, and what came of it?',
    hint: 'A tracker I built for a food bank. They still use it every week.',
  },
  {
    id: 'want',
    part: 'What I want',
    lead: '',
    ask: 'What job do you want next, and what matters to you in a company?',
    hint: 'A first job at a tech company, working with customers. A team I can learn from in person.',
  },
  {
    id: 'start',
    part: 'What I want',
    lead: 'When I can start',
    ask: 'When can you start?',
    hint: 'Two weeks after an offer.',
  },
  {
    id: 'avoid',
    part: 'Watch out for',
    lead: '',
    ask: 'What should Rolebook know you have not done, or do not want?',
    hint: "I haven't used Salesforce. I don't want cold-call sales.",
  },
] as const;

export function aboutFromAnswers(answers: Record<string, unknown>): string {
  const parts = new Map<string, string[]>();
  for (const q of QUESTIONS) {
    const lines = String(answers[q.id] ?? '')
      .slice(0, 3000)
      .replace(/<!--|-->/g, '')
      .split('\n')
      .map((l) => l.trim().replace(/^(?:#+|[-*•])\s*/, ''))
      .filter(Boolean);
    if (!lines.length) continue;
    const say = lines.map((l, i) => `- ${q.lead && i === 0 ? `${q.lead}: ` : ''}${l}`);
    parts.set(q.part, [...(parts.get(q.part) ?? []), ...say]);
  }
  if (!parts.size) throw new Error('Answer at least one question first.');
  return `${[...parts].map(([title, lines]) => `${title === 'About me' ? '#' : '##'} ${title}\n\n${lines.join('\n')}`).join('\n\n')}\n`;
}
