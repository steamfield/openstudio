/** The suggested headline and the nonblocking warning shared by Publish and agent checks. */

import type { SupportedSpec } from './spec-kind';

/** New imports invite the author to write the finding in their own words. */
export const STARTER_TITLE = 'What does your data show?';

/** An author may intentionally publish the question or leave the title blank. */
export function starterTitleWarning(spec: SupportedSpec) {
  const title = spec.chrome?.title;
  const text = typeof title === 'string' ? title : title?.text;
  if (typeof text !== 'string' || text.trim() !== STARTER_TITLE) return;
  return {
    code: 'title.starter',
    severity: 'warning' as const,
    path: '/chrome/title',
    message: `Readers will see the starter title “${STARTER_TITLE}”`,
  };
}
