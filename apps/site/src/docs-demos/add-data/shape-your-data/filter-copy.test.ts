/** @vitest-environment node */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('pins the editor-only missing-column refusal copied by W6', () => {
  const editor = readFileSync(
    new URL('../../../../../web/src/steps/data/FilterRows.tsx', import.meta.url),
    'utf8',
  );
  const walkthrough = readFileSync(new URL('./use-shape-your-data.tsx', import.meta.url), 'utf8');
  expect(editor).toContain(`Choose a column for condition \${position + 1}.`);
  expect(walkthrough).toContain('Choose a column for condition 1.');
});
