// Post-processing to make LLM output sound more human

const ROBOTIC_PHRASES: [RegExp, string][] = [
  [/\bIn today's (fast-paced|rapidly evolving|ever-changing)\b/gi, 'These days'],
  [/\bIn the (world|realm|landscape) of\b/gi, 'In'],
  [/\bAs (a|an) (AI|language model|large language model)\b/gi, 'As a software engineer'],
  [/\bIt's (important|crucial|essential|vital|critical) to (note|understand|remember)\b/gi, 'Note:'],
  [/\bLet's (dive into|explore|unpack|delve into)\b/gi, "Here's"],
  [/\bIn conclusion,?\b/gi, 'Bottom line:'],
  [/\bTo summarize,?\b/gi, 'TL;DR:'],
  [/\bLastly,?\b/gi, 'Finally,'],
  [/\bFurthermore,?\b/gi, 'Also,'],
  [/\bMoreover,?\b/gi, 'On top of that,'],
  [/\bNevertheless,?\b/gi, 'Still,'],
  [/\bNotwithstanding\b/gi, 'Despite that'],
  [/\butilize\b/gi, 'use'],
  [/\boptimal\b/gi, 'best'],
  [/\bfacilitate\b/gi, 'help'],
  [/\bleverage\b/gi, 'use'],
  [/\bsynerg(y|ize|istic)\b/gi, 'collaboration'],
  [/\bparadigm shift\b/gi, 'big change'],
  [/\bgame.?changer\b/gi, 'big deal'],
  [/\bcutting.?edge\b/gi, 'modern'],
  [/\bstate.?of.?the.?art\b/gi, 'latest'],
  [/\bseamless(ly)?\b/gi, 'smooth$1'],
  [/\brobust\b/gi, 'solid'],
  [/\bscalable solution\b/gi, 'solution that scales'],
  [/\bempowering (users|developers|teams)\b/gi, 'helping $1'],
];

export function humanize(text: string): string {
  let result = text;

  for (const [pattern, replacement] of ROBOTIC_PHRASES) {
    result = result.replace(pattern, replacement);
  }

  // Trim excessive blank lines (3+ → 2)
  result = result.replace(/\n{3,}/g, '\n\n');

  // Trim whitespace
  result = result.trim();

  return result;
}
