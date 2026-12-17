import { expect, it } from 'vitest';
import { after } from '../test/fixtures/broken-recipe';
import { monthlyRates, springSequence } from '../test/generate/sequence';
import { sequenceReport } from './sequence';

function withoutNorth() {
  const base = monthlyRates();
  return after(base, 'data.editSource', {
    source: base.source.filter((row) => row.Region !== 'North'),
    sourceFields: base.sourceFields,
  });
}

it('includes later affected filters and referenced point notes when playback fails at the intro', () => {
  const sequence = springSequence();
  sequence.intro = {
    style: 'draw',
    durationMs: 1200,
    spec: { transform: [{ filter: { field: 'Region', equal: 'North' } }] },
  };
  sequence.steps[2].spec = { annotations: [{ ref: 'low' }] };
  sequence.steps[3].spec = { annotations: [{ ref: 'low', visible: false }] };
  const report = sequenceReport({ ...withoutNorth(), sequence });
  expect(report.split('\n')).toEqual([
    'Playback blocked. Static images show the base chart only.',
    'Unverified steps with missing series: focus, zoom.',
    ...['chart', 'phone'].map(
      (size) =>
        `${size} · intro · intro.spec.transform[0].filter · The filter matches no visible series. · Choose a visible series from the base chart or remove the filter.`,
    ),
  ]);
});

it('warns about one missing series without blocking a view that still draws its other series', () => {
  const sequence = springSequence();
  sequence.steps = sequence.steps.slice(0, 1);
  sequence.steps[0].spec = {
    transform: [{ filter: { field: 'Region', oneOf: ['North', 'West'] } }],
  };
  const report = sequenceReport({ ...withoutNorth(), sequence });
  expect(
    report.split('\n').filter((line) => !line.startsWith('intro ') && !line.startsWith('band ')),
  ).toEqual([
    'Review missing series in band. Playback still works.',
    'chart · Timed sequence',
    'phone · Timed sequence',
  ]);
});
