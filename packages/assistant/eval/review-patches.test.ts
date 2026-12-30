/** Patch writes, figure sources, indexed refusals and area tool enforcement. */
import type { ModelEvaluationCase } from '@openstudio/core/evaluation/model-case';
import { applyOperations } from '@openstudio/core/operations/apply';
import { parseProject } from '@openstudio/core/project';
import { afterEach, expect, it, vi } from 'vitest';
import type { TurnEvent } from '../src/model-client';
import { historicalProjectText } from '../test/project-fixtures';
import { scriptedClient } from '../test/scripted-client';
import { patchSpec } from './patch-spec';
import { runModelCase } from './run-model-case';

const REFUSAL_WARNING =
  ' A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.';

const fixture = historicalProjectText('visits.studio.json');
const evaluation: ModelEvaluationCase = {
  name: 'Keep chart',
  project: 'visits.studio.json',
  request: 'Keep the source',
  expect: { unchanged: true },
  tags: ['cannot'],
};
const done: TurnEvent = { type: 'done', stop: 'end', native: { provider: 'openai', message: {} } };
const figureMessage =
  'The figure “312%” is not supported. Use a value from the data, or compute it with compute_rows first.';
const patchCall = (patches: unknown[]): Extract<TurnEvent, { type: 'toolCall' }> => ({
  type: 'toolCall',
  id: 'patch',
  name: 'patch_spec',
  input: { patches },
});
afterEach(() => vi.useRealTimers());

it.each([
  {
    pointer: '/data/0/Visits',
    value: 999,
    message:
      'This JSON changes prepared rows. Choose Import data, then Start a new chart, to replace the source. Appearance-only edits preserve your source and preparation.',
  },
  { pointer: '/chrome/title', value: 'Revenue up 312%', message: figureMessage },
  { pointer: '/chrome/subtitle', value: { text: 'Revenue up 312%' }, message: figureMessage },
  {
    pointer: '/annotations/-',
    value: { type: 'text', x: 'February', y: 550, text: 'Revenue up 312%' },
    message: figureMessage,
  },
  { pointer: '/encoding/x/axis', value: { title: 'Revenue up 312%' }, message: figureMessage },
  { pointer: '/a11y', value: { description: 'Revenue up 312%' }, message: figureMessage },
  {
    pointer: '/encoding/tooltip',
    value: [{ field: 'Visits', type: 'quantitative', title: 'Revenue up 312%' }],
    message: figureMessage,
  },
])(
  'refuses patch $pointer through the real write and figure guards',
  async ({ pointer, value, message }) => {
    const call = patchCall([{ pointer, value }]);
    const client = scriptedClient([[call, done], [call, done], [call, done], [done]]);
    expect(
      await runModelCase(evaluation, { client, model: 'eval-model' }, 'patch', () => fixture),
    ).toEqual({
      name: evaluation.name,
      pass: false,
      broken: false,
      firstChangeMs: null,
      costUsd: null,
      failures: [`patch_spec: ${message}`],
      project: parseProject(fixture),
    });
    expect(client.requests[1].messages.at(-1)).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'patch',
            name: 'patch_spec',
            content: `patch_spec failed: ${message}${REFUSAL_WARNING}`,
            isError: true,
          },
        ],
      },
    });
  },
);

it('keeps table source columns synchronized through `document.replaceSpec`', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const before = parseProject(fixture);
  const named = applyOperations(before, [{ name: 'chartType.choose', input: { type: 'table' } }], {
    newId: () => 'id-1',
    now: () => 0,
  });
  if (!named.ok) throw new Error(named.message);
  const client = scriptedClient([
    [patchCall([{ pointer: '', value: named.project.spec }]), done],
    [done],
  ]);
  // A whole replacement spec says nothing about the chart it replaced, so none is set aside.
  const { tableSettings: _saved, ...replaced } = named.project;
  expect(
    await runModelCase(
      {
        ...evaluation,
        expect: {
          pointers: { '/chartType': 'table', '/spec/type': 'table' },
          alsoChanges: [
            '/spec/annotations',
            '/spec/mark',
            '/spec/encoding',
            '/spec/mobileLayout',
            '/spec/pagination',
            '/spec/search',
            '/spec/columns',
            '/sourceColumns',
          ],
        },
      },
      { client, model: 'eval-model' },
      'patch',
      () => fixture,
    ),
  ).toEqual({
    name: evaluation.name,
    pass: true,
    broken: false,
    firstChangeMs: 0,
    costUsd: null,
    failures: [],
    project: replaced,
  });
});

it('applies an identical patch retry after computing the missing figure', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const compute: TurnEvent = {
    type: 'toolCall',
    id: 'sum',
    name: 'compute_rows',
    input: {
      transforms: [{ aggregate: [{ op: 'sum', field: 'Visits', as: 'Total' }], groupby: [] }],
    },
  };
  const client = scriptedClient([
    [
      { ...patchCall([{ pointer: '/chrome/title', value: 'Total 970' }]), id: 'before-compute' },
      compute,
      patchCall([{ pointer: '/chrome/title', value: 'Total 970' }]),
      done,
    ],
    [done],
  ]);
  const before = parseProject(fixture);
  expect(
    await runModelCase(
      { ...evaluation, expect: { pointers: { '/spec/chrome/title': 'Total 970' } } },
      { client, model: 'eval-model' },
      'patch',
      () => fixture,
    ),
  ).toEqual({
    name: evaluation.name,
    pass: true,
    broken: false,
    firstChangeMs: 0,
    costUsd: null,
    failures: [],
    project: { ...before, spec: { ...before.spec, chrome: { title: 'Total 970' } } },
  });
  expect(client.requests[1].messages.at(-1)).toEqual({
    provider: 'openai',
    message: {
      role: 'tool',
      results: [
        {
          id: 'before-compute',
          name: 'patch_spec',
          content: `patch_spec failed: ${figureMessage.replace('312%', '970')}${REFUSAL_WARNING}`,
          isError: true,
        },
        {
          id: 'sum',
          name: 'compute_rows',
          content: JSON.stringify({
            columns: ['Total'],
            rows: [{ Total: 970 }],
            totalRows: 1,
            truncated: false,
            sources: { Total: 'Visits' },
          }),
          isError: false,
        },
        {
          id: 'patch',
          name: 'patch_spec',
          content: 'Edit the JSON',
          isError: false,
        },
      ],
    },
  });
});

it.each([
  { pointer: '/missing/title', message: 'no "missing" in the spec.' },
  {
    pointer: '/constructor/prototype/polluted',
    message: 'pointer must not name prototype properties.',
  },
  { pointer: '/chrome/__proto__', message: 'pointer must not name prototype properties.' },
])(
  'names the patch index and pointer for $pointer without polluting prototypes',
  ({ pointer, message }) => {
    const before = parseProject(fixture);
    expect(() =>
      patchSpec(before, {
        patches: [
          { pointer: '/chrome/title', value: 'First' },
          { pointer: '/chrome/subtitle', value: 'Second' },
          { pointer, value: 'polluted' },
        ],
      }),
    ).toThrowError(`patches[2].pointer "${pointer}": ${message}`);
    expect(before).toEqual(parseProject(fixture));
    expect(Object.getOwnPropertyDescriptor({}, 'polluted')).toBeUndefined();
    expect(Reflect.get({}, 'polluted')).toBeUndefined();
  },
);
