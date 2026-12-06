/** The stacked agents chart lists only highlighted series under its plot. */
import { expect, test } from 'vitest';
import { buildAgentSession } from './agent-session';
import { stackedSpec } from './stacked-spec';

test('a highlighted chart labels only its highlighted series, and an unhighlighted one keeps every label', () => {
  const turns = buildAgentSession().turns;
  const labels = turns.map((turn) => {
    const spec = stackedSpec(turn.end.project);
    return 'type' in spec ? 'table' : (spec.labels ?? 'all');
  });
  const highlightedFrom = turns.findIndex((turn) => {
    const spec = stackedSpec(turn.end.project);
    if ('type' in spec) return false;
    const color = spec.encoding.color;
    return Boolean(color && 'field' in color && color.highlight?.length);
  });
  expect(highlightedFrom).toBeGreaterThan(0);
  expect(labels).toEqual(
    turns.map((_, index) => (index < highlightedFrom ? labels[index] : { highlightedOnly: true })),
  );
  expect(labels.slice(0, highlightedFrom)).not.toContainEqual({ highlightedOnly: true });
});
