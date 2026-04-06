import type { AppConfig, FewShotExample, PostFormat, Topic } from '../types/domain.js';

const FORMAT_INSTRUCTIONS: Record<PostFormat, string> = {
  standard: `Structure the post as:
1. A strong first-line hook — a specific scenario, number, or surprising fact (not a generic statement)
2. Explain the core mechanism or concept in plain language — name the actual technique/algorithm/pattern, not just the category
3. One real-world example starting with "Example:" — must include a specific system, number, or decision point
4. One actionable takeaway starting with "Actionable takeaway:" — something the reader can apply today
5. End with a conversation-starting question tied to a real tradeoff or decision engineers face

The reader must walk away knowing one concrete thing they didn't know before reading this post.`,

  'hot-take': `Write a contrarian / hot-take post.
- Start with "Unpopular opinion:" or "Hot take:" or "Nobody talks about this:"
- State one bold, specific opinion — no hedging, no "it depends"
- Back it up with one concrete reason from real engineering experience
- Keep it under 220 characters total including the opener
- End with "Agree?" or "Fight me." or a one-line challenge question
- No lists, no bullet points, no hashtags in the body`,

  tutorial: `Write a mini-tutorial / how-to post.
- Open with a one-sentence problem statement grounded in a real scenario ("If you've ever had X fail in prod...")
- Give exactly 3 numbered concrete steps — each step is one clear action, not a concept
- Include an actual code snippet, command, or config value (inline, no fenced blocks) — make it copy-paste useful
- Name the specific library, tool, or flag being used
- End with "Try it — takes 5 minutes." or similar low-commitment CTA`,

  'common-mistake': `Write a "common mistake" post.
- Open with "I see this mistake every week:" or "This bug costs teams hours:"
- Describe the wrong approach in 1–2 sentences — be specific about what code/config/decision is wrong
- Clearly show the right approach in 1–2 sentences — name the correct method, pattern, or setting
- One sentence on why it matters in production (latency, data loss, cost, etc.)
- End with a question like "How do you handle this in your codebase?"`,

  question: `Write an opinion post that ends with a question.
- Start with a concrete observation or strong opinion from real engineering experience (1–2 sentences)
- Give one specific reason or evidence that backs it up
- End with one focused question that invites engineers to share their own experience
- The opinion/insight must stand alone — the question is optional frosting, not the point
- No lists, no steps — conversational prose only`,

  comparison: `Write a comparison post.
- First line: clear "X vs Y" framing tied to the topic
- 2–3 short bullet points showing real, practical differences — include specific numbers, latencies, or failure modes where possible
- "Use X when..." and "Use Y when..." — one line each, specific scenarios not abstract properties
- One sentence opinionated recommendation at the end
- End with a question like "Which do you default to?"`,

  thread: `Write a Twitter/X thread.
- Tweet 1 (hook): One sentence that makes engineers stop scrolling — use a specific scenario or surprising fact. Max 240 chars. No hashtags.
- Tweet 2–4: Each tweet = one key insight, mechanism, or step. Include at least one specific number, tradeoff, or named concept. Max 260 chars each. Self-contained.
- Tweet 5 (close): Actionable takeaway + one question. Max 260 chars.
- Separate each tweet with a line containing only "---"
- Each tweet must make sense on its own if shared individually
- No hashtags inside tweets — they go after the last "---"`,

  explainer: `Write a technical explainer post that actually teaches something.
- Hook: Open with a real-world problem or surprising scenario that makes the concept feel necessary ("You have 50M PDFs. A user asks a question. How do you find the answer?")
- Explain the core concept in 2–3 sentences — name the actual algorithm, protocol, or mechanism (e.g. BM25, MCP, consistent hashing). Define it without dumbing it down.
- One concrete detail that most people don't know: a tradeoff, a failure mode, a design choice, or a specific number (e.g. "IDF crushes the score of words that appear in >50% of docs — that's why 'the' never ranks high")
- Optional: one 2–3 line code example or config snippet showing the concept in action (inline, realistic)
- End with the "so what" — one sentence on when this actually matters in production, then a question that opens a real debate

The post must leave the reader with one specific, transferable insight they can use or discuss. Generic explanations that could apply to any technology are not acceptable.`,
};

function buildPersonaBlock(config: AppConfig): string {
  const { persona } = config;
  const lines: string[] = [];

  if (persona.name) lines.push(`Author: ${persona.name}`);
  if (persona.bio) lines.push(`Background: ${persona.bio}`);
  if (persona.writingStyle) lines.push(`Writing style: ${persona.writingStyle}`);
  if (persona.avoidPhrases?.length) {
    lines.push(`Never use these phrases: ${persona.avoidPhrases.join(', ')}`);
  }

  return lines.length > 0 ? `\n## Voice\n${lines.join('\n')}` : '';
}

function buildExamplesBlock(examples: FewShotExample[]): string {
  if (examples.length === 0) return '';
  const block = examples
    .map(
      (e, i) =>
        `Example ${i + 1}${e.platform ? ` (${e.platform})` : ''}:\n"""\n${e.text.trim()}\n"""`,
    )
    .join('\n\n');
  return `\n## Reference examples (match this voice and style, do NOT copy content)\n${block}`;
}

export function buildPrompt(
  topic: Topic,
  format: PostFormat,
  config: AppConfig,
  examples: FewShotExample[] = [],
): string {
  const personaBlock = buildPersonaBlock(config);
  const examplesBlock = buildExamplesBlock(examples);
  const formatInstructions = FORMAT_INSTRUCTIONS[format];

  return [
    "You are writing a social media post for a software engineer's personal brand.",
    `Topic: ${topic.title}`,
    `Tone: ${config.content.tone}`,
    'Write for senior engineers and builders who have seen every generic post.',
    'Be specific: name the actual algorithm, tool, protocol, or pattern. Use real numbers, latencies, or failure modes.',
    'Avoid fluff, hype, and advice that could apply to any topic.',
    'The reader must learn or think about something specific — not just feel vaguely informed.',
    'Do not mention that this was AI-generated.',
    'Do not output headings, labels, or meta-commentary — only the final post text.',
    personaBlock,
    examplesBlock,
    `\n## Format: ${format.toUpperCase()}`,
    formatInstructions,
    config.content.includeCTA && format !== 'hot-take' && format !== 'question'
      ? '\nIf there is no question at the end, add a brief natural CTA.'
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
