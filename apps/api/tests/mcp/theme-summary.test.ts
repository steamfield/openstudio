/** A saved project can carry arbitrary text in its theme reference. */
import { expect, test } from 'bun:test';
import { newChartFromText } from '@openstudio/core/new-chart';
import { themeSummary } from '../../src/mcp/theme-summary';

const project = newChartFromText('Branch,Visits\nCentral,8700');
const guidance =
  'Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.';

test.each([
  { id: 'desk', name: ' ' },
  { id: '', name: 'Desk' },
])('an incomplete reference $id/$name cannot identify the theme', (ref) => {
  expect(themeSummary({ ...project, theme: { ref } })).toBe(
    `Theme: saved snapshot with no known reference. ${guidance}`,
  );
});

test('an oversized theme reference is bounded and visibly shortened', () => {
  const ref = { id: 'd'.repeat(81), name: 'Editor'.repeat(14) };
  expect(themeSummary({ ...project, theme: { ref } })).toBe(
    `Theme: "${'Editor'.repeat(13)}Ed…" (id "${'d'.repeat(80)}…"). ${guidance}`,
  );
});
