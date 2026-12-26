import { expect, test } from 'bun:test';
import {
  CellReadError,
  GeographyLoadError,
  ImportRefusedError,
  ProjectFormatError,
} from '@openstudio/core/errors';
import { NewerProjectError } from '@openstudio/core/project-format/version';
import { formatReport } from '@openstudio/core/render-report/format';
import { renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { AssistantRecordError } from '@openstudio/library/assistant-record';
import { ChartNotFoundError, StaleWriteError, StoreFullError } from '@openstudio/library/errors';
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import {
  chartLinkLine,
  operationFailure,
  textResult,
  thrownFailure,
  writeResult,
} from '../../src/mcp/results';
import { mcpTestApp } from '../helpers/mcp-client';

test.each([
  new ChartNotFoundError('gone'),
  new StoreFullError('The chart folder is full. Free some space and try again.'),
  new AssistantRecordError('Invalid assistant record.'),
  new StaleWriteError('Read again.', null),
  new NewerProjectError('9.0.0'),
  new ProjectFormatError('Invalid chart.'),
  new CellReadError('Not a number.'),
  new ImportRefusedError('Too many rows.'),
  new SyntaxError('Invalid JSON.'),
])('passes through a typed refusal: %s', (error) => {
  const { context, records } = mcpTestApp();
  expect(thrownFailure(error, context.logger)).toEqual({
    content: [{ type: 'text', text: error.message }],
    isError: true,
  });
  expect(records).toEqual([]);
});

test('a boundary set that failed to load says so in the server words and logs one warning', () => {
  const { context, records } = mcpTestApp();
  const cause = new Error('Cannot find module us-atlas/states-10m.json');
  expect(thrownFailure(new GeographyLoadError('US states', { cause }), context.logger)).toEqual({
    content: [
      {
        type: 'text',
        text: 'The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed.',
      },
    ],
    isError: true,
  });
  expect(records).toEqual([
    {
      level: 'warn',
      time: expect.any(String),
      msg: 'MCP geography load failed',
      cause: { type: 'Error', message: cause.message, stack: cause.stack },
    },
  ]);
});

test.each([new Error('private rows'), 'private rows', null])(
  'unknown failure has fixed text and one error record: %s',
  (error) => {
    const { context, records } = mcpTestApp();
    expect(thrownFailure(error, context.logger)).toEqual({
      content: [
        { type: 'text', text: 'OpenStudio could not finish that. The server log has the details.' },
      ],
      isError: true,
    });
    expect(records).toEqual([
      {
        level: 'error',
        time: expect.any(String),
        msg: 'MCP tool failed',
        cause:
          error instanceof Error
            ? { type: 'Error', message: 'private rows', stack: error.stack }
            : error,
      },
    ]);
  },
);

test.each(['unknown', 'input', 'refused', 'invalid'] as const)(
  'operation %s refusal keeps its message and batch position',
  (reason) => {
    const { context, records } = mcpTestApp();
    expect(
      operationFailure({ ok: false, reason, message: 'Choose a column.' }, context.logger, {
        index: 1,
        name: 'axis.setTitle',
      }),
    ).toEqual({
      content: [{ type: 'text', text: 'Call 2 (axis.setTitle): Choose a column.' }],
      isError: true,
    });
    expect(records).toEqual([]);
  },
);

test('unexpected operation failure logs its cause once and hides the message', () => {
  const { context, records } = mcpTestApp();
  expect(
    operationFailure(
      { ok: false, reason: 'unexpected', message: 'private', cause: 'compiler crashed' },
      context.logger,
    ),
  ).toEqual({
    content: [
      { type: 'text', text: 'OpenStudio could not finish that. The server log has the details.' },
    ],
    isError: true,
  });
  expect(records).toEqual([
    {
      level: 'error',
      time: expect.any(String),
      msg: 'MCP operation failed',
      cause: 'compiler crashed',
    },
  ]);
});

test('write result preserves labels, notes, chart id, revision, encoded editor link and report', async () => {
  const { context } = mcpTestApp();
  const project = titledChart('Revenue');
  const report = formatReport(renderReport(project, reportSizes(project)));
  expect(textResult('First', '', 'Second')).toEqual({
    content: [{ type: 'text', text: 'First\n\nSecond' }],
  });
  expect(chartLinkLine('http://127.0.0.1:6170/', 'a/b #')).toBe(
    'Editor: http://127.0.0.1:6170/#/chart/a%2Fb%20%23',
  );
  expect(
    await writeResult(context, {
      id: 'chart-1',
      revision: 3,
      labels: ['Title changed', 'Legend hidden'],
      notes: ['Clarity theme', 'Editor opened'],
      project,
    }),
  ).toEqual({
    content: [
      {
        type: 'text',
        text: `Title changed\n\nLegend hidden\n\nClarity theme\n\nEditor opened\n\nChart: chart-1\n\nRevision: 3\n\nEditor: http://127.0.0.1/#/chart/chart-1\n\nFile: /tmp/example/charts/chart-1.studio.json\n\n${report}`,
      },
    ],
  });
  expect(
    await writeResult(
      { ...context, folder: null },
      {
        id: 'chart-1',
        revision: 1,
        labels: [],
        project,
        image: false,
      },
    ),
  ).toEqual({
    content: [
      {
        type: 'text',
        text: `Chart: chart-1\n\nRevision: 1\n\nEditor: http://127.0.0.1/#/chart/chart-1\n\n${report}`,
      },
    ],
  });
});
