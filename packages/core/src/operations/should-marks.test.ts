/** Authored mark and label shapes survive the Should controls. */
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { chartProject } from '../../test/generate/charts';
import { changedPointers, isTouched } from '../../test/json-pointers';
import { newProject } from '../project';
import { REFINE_CONTROLS } from '../refine/controls';
import { chartOf } from '../spec-kind';
import type { OperationCall } from './types';

const revenueSpec = {
  ...chartProject('line', { refine: 0 }).spec,
  endpointLabels: { format: '$,.0f' },
};

test.each([
  ['linear', 'Draw straight lines'],
  ['step', 'Draw stepped lines'],
  ['monotone', 'Draw smooth lines'],
] as const)('sets %s interpolation', (curve, label) => {
  const project = authored('line', (chart) => {
    chart.mark = { type: 'line', interpolate: curve === 'step' ? 'linear' : 'step' };
  });
  expectRefineEdit(
    project,
    { name: 'lines.setInterpolation', input: { curve } },
    (chart) => {
      chart.mark = curve === 'monotone' ? { type: 'line' } : { type: 'line', interpolate: curve };
    },
    label,
  );
});

test.each([
  ['all', true, 'Show points on the lines'],
  ['endpoints', 'endpoints', 'Show points at the line ends'],
] as const)('sets %s chart-level points', (choice, point, label) => {
  expectRefineEdit(
    refineProject('line'),
    { name: 'lines.setPoints', input: { choice } },
    (chart) => {
      chart.mark = { type: 'line', point };
    },
    label,
  );
});

test('none clears chart and series point settings and removes empty series entries', () => {
  const project = authored('line', (chart) => {
    chart.mark = { type: 'line', point: true };
    chart.seriesStyles = { Acme: { showPoints: true }, Beta: { showPoints: true, opacity: 0.5 } };
  });
  expectRefineEdit(
    project,
    { name: 'lines.setPoints', input: { choice: 'none' } },
    (chart) => {
      chart.mark = { type: 'line' };
      chart.seriesStyles = { Beta: { opacity: 0.5 } };
    },
    'Hide points on the lines',
  );
});

test.each([true, false])('labels highlighted bars only %s', (on) => {
  const project = authored('bar', (chart) => {
    chart.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme'] };
    chart.labels = { color: '#333333', ...(on ? {} : { highlightedOnly: true }) };
  });
  expectRefineEdit(
    project,
    { name: 'labels.setHighlightedOnly', input: { on } },
    (chart) => {
      chart.labels = { color: '#333333', ...(on ? { highlightedOnly: true } : {}) };
    },
    on ? 'Label only highlighted bars' : 'Label every bar',
  );
});

test.each([
  [false, true, 'Show value labels first.'],
  [true, false, 'Turn on highlight first.'],
] as const)(
  'highlight-only labels require shown %s and highlight %s',
  (shown, highlight, message) => {
    const project = authored('bar', (chart) => {
      chart.labels = shown;
      if (highlight)
        chart.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme'] };
    });
    expect(run(project, 'labels.setHighlightedOnly', { on: true })).toEqual({
      ok: false,
      reason: 'refused',
      message,
    });
  },
);

test('endpoint affixes preserve the number format and clear independently', () => {
  const project = newProject(structuredClone(revenueSpec));
  expectRefineEdit(
    project,
    { name: 'labels.setEndpointAffixes', input: { prefix: '$', suffix: 'bn' } },
    (chart) => {
      chart.endpointLabels = { format: '$,.0f', prefix: '$', suffix: 'bn' };
    },
    'Set the endpoint label prefix to “$” and suffix to “bn”',
  );
  const withAffixes = newProject({
    ...structuredClone(revenueSpec),
    endpointLabels: { format: '$,.0f', prefix: '$', suffix: 'bn' },
  });
  expectRefineEdit(
    withAffixes,
    { name: 'labels.setEndpointAffixes', input: { prefix: '', suffix: '' } },
    (chart) => {
      chart.endpointLabels = { format: '$,.0f' };
    },
    'Clear the endpoint label prefix and suffix',
  );
});

test('endpoint affixes normalize true and refuse false', () => {
  const enabled = authored('line', (chart) => {
    chart.endpointLabels = true;
  });
  expectRefineEdit(
    enabled,
    { name: 'labels.setEndpointAffixes', input: { prefix: '$', suffix: 'bn' } },
    (chart) => {
      chart.endpointLabels = { show: true, prefix: '$', suffix: 'bn' };
    },
    'Set the endpoint label prefix to “$” and suffix to “bn”',
  );
  expect(
    run(
      authored('line', (chart) => {
        chart.endpointLabels = false;
      }),
      'labels.setEndpointAffixes',
      { prefix: '$', suffix: 'bn' },
    ),
  ).toEqual({ ok: false, reason: 'refused', message: 'Show endpoint labels first.' });
});

test.each([{ prefix: '$' }, { suffix: ' kg' }])(
  'pie labels require an amount format before %j',
  (input) => {
    const start = refineProject('pie');
    expect(run(start, 'labels.setFormat', input)).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Automatic shows shares. Choose a number format before adding a prefix or suffix.',
    });
    expectRefineEdit(
      start,
      { name: 'labels.setFormat', input: { ...input, format: ',.0f' } },
      (chart) => {
        chart.labels = { color: '#333333', ...input, format: ',.0f' };
      },
      `Set label format to “,.0f” and ${'prefix' in input ? 'prefix to “$”' : 'suffix to “ kg”'}`,
    );
  },
);
test.each(['.1%', '.1f%', 'percent', '.2p'])(
  'pie labels refuse raw percentages in %s',
  (format) => {
    expect(run(refineProject('pie'), 'labels.setFormat', { format })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Use Automatic for slice percentages. A number format applies to the amount.',
    });
  },
);

test.each([
  ['lines.setInterpolation', { curve: 'linear' }, 'Line interpolation'],
  ['lines.setPoints', { choice: 'all' }, 'Point symbols'],
] as const)('%s refuses area charts', (name, input, setting) => {
  expect(run(refineProject('area'), name, input)).toEqual({
    ok: false,
    reason: 'refused',
    message: `${setting} does not apply to an area chart.`,
  });
});

test.each([
  { name: 'lines.setInterpolation', input: { curve: 'linear' } },
  { name: 'lines.setPoints', input: { choice: 'endpoints' } },
  { name: 'labels.setHighlightedOnly', input: { on: true } },
  { name: 'labels.setEndpointAffixes', input: { prefix: '$', suffix: '' } },
] satisfies OperationCall[])('$name bounds normalization of shorthand settings', (call) => {
  const project = authored('line', (chart) => {
    chart.mark = 'line';
    chart.endpointLabels = true;
  });
  const beforeProject =
    call.name === 'labels.setHighlightedOnly'
      ? authored('bar', (chart) => {
          chart.labels = true;
          chart.encoding.color = { field: 'company', type: 'nominal', highlight: 'Acme' };
        })
      : project;
  const before = chartOf(beforeProject.spec);
  const applied = run(beforeProject, call.name, call.input);
  if (!before || !applied.ok) throw new Error('Expected a successful chart edit.');
  const after = chartOf(applied.project.spec);
  if (!after) throw new Error('Expected a chart.');
  const control = REFINE_CONTROLS[call.name];
  expect(control.read(after, call.input)).toEqual(call.input);
  expect(
    changedPointers(before, after).filter(
      (path) => !isTouched(path, control.touches(before, call.input)),
    ),
  ).toEqual([]);
});

test('line interpolation preserves authored mark paint and width', () => {
  expectRefineEdit(
    authored('line', (chart) => {
      chart.mark = { type: 'line', stroke: '#123456', strokeWidth: 4, point: true };
    }),
    { name: 'lines.setInterpolation', input: { curve: 'step' } },
    (chart) => {
      chart.mark = {
        type: 'line',
        stroke: '#123456',
        strokeWidth: 4,
        point: true,
        interpolate: 'step',
      };
    },
    'Draw stepped lines',
  );
});

test('hiding points clears false overrides while preserving other series and mark settings', () => {
  expectRefineEdit(
    authored('line', (chart) => {
      chart.mark = { type: 'line', point: 'endpoints', interpolate: 'linear', strokeWidth: 4 };
      chart.seriesStyles = {
        Acme: { showPoints: false },
        Beta: { showPoints: true, lineStyle: 'dotted' },
        Other: { opacity: 0.5 },
      };
    }),
    { name: 'lines.setPoints', input: { choice: 'none' } },
    (chart) => {
      chart.mark = { type: 'line', interpolate: 'linear', strokeWidth: 4 };
      chart.seriesStyles = { Beta: { lineStyle: 'dotted' }, Other: { opacity: 0.5 } };
    },
    'Hide points on the lines',
  );
});

test('hiding points without series styles does not create them', () => {
  expectRefineEdit(
    authored('line', (chart) => {
      chart.mark = { type: 'line', point: true };
      delete chart.seriesStyles;
    }),
    { name: 'lines.setPoints', input: { choice: 'none' } },
    (chart) => {
      chart.mark = { type: 'line' };
    },
    'Hide points on the lines',
  );
});

test('hiding points preserves styles for series named like object properties', () => {
  expectRefineEdit(
    authored('line', (chart) => {
      chart.mark = { type: 'line', point: true };
      chart.seriesStyles = { ['__proto__']: { opacity: 0.5, showPoints: true } };
    }),
    { name: 'lines.setPoints', input: { choice: 'none' } },
    (chart) => {
      chart.mark = { type: 'line' };
      chart.seriesStyles = { ['__proto__']: { opacity: 0.5 } };
    },
    'Hide points on the lines',
  );
});

test('highlight-only labels refuse an authored none density', () => {
  const project = authored('bar', (chart) => {
    chart.labels = { density: 'none' };
    chart.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme'] };
  });
  expect(run(project, 'labels.setHighlightedOnly', { on: true })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Show value labels first.',
  });
});

test('label every bar clears highlighted-only labels after highlight is removed', () => {
  expectRefineEdit(
    authored('bar', (chart) => {
      chart.labels = { color: '#333333', highlightedOnly: true };
    }),
    { name: 'labels.setHighlightedOnly', input: { on: false } },
    (chart) => {
      chart.labels = { color: '#333333' };
    },
    'Label every bar',
  );
});

test('endpoint affixes refuse an authored hidden configuration', () => {
  const project = authored('line', (chart) => {
    chart.endpointLabels = { show: false, format: ',.0f' };
  });
  expect(run(project, 'labels.setEndpointAffixes', { prefix: '$', suffix: '' })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Show endpoint labels first.',
  });
});

test('endpoint affixes clear a prefix independently while retaining authored settings', () => {
  expectRefineEdit(
    authored('line', (chart) => {
      chart.endpointLabels = { show: true, format: ',.0f', prefix: '$', suffix: 'bn' };
    }),
    { name: 'labels.setEndpointAffixes', input: { prefix: '', suffix: 'm' } },
    (chart) => {
      chart.endpointLabels = { show: true, format: ',.0f', suffix: 'm' };
    },
    'Set the endpoint label suffix to “m”',
  );
});
