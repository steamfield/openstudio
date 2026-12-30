/** Checks the human-readable source facts against what can leave the editor. */
import { queryOrigin } from '@openstudio/core/opendata/query-origin';
import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { assistantChart } from '../test/assistant-projects';
import { buildSentPreview } from './assistant-preview';

it('names the verified period and observed years with rows off, omitting unverified filters', () => {
  const saved = queryOrigin(
    {
      sql: 'SELECT * FROM city/revenue WHERE year BETWEEN ? AND ?',
      params: [2020, 2025],
      title: 'Annual revenue',
    },
    0,
  );
  if (!saved.ok) throw Error(saved.reason);
  const project = { ...assistantChart(), dataOrigin: saved.origin };
  const sources = [true, false].map((sourceAccepted) =>
    buildSentPreview({
      project,
      sendRows: false,
      sourceAccepted,
      connection: { state: 'none' },
      nativeMessages: [],
      request: 'Explain',
    }).parts.filter((part) => part.label === 'Source'),
  );
  expect(sources).toEqual([
    [
      {
        label: 'Source',
        text: 'Annual revenue (city/revenue). Retrieved 1970-01-01T00:00:00.000Z. Filtered to 2020–2025. Observed years: 2023, 2024.',
      },
    ],
    [
      {
        label: 'Source',
        text: 'Annual revenue (city/revenue). Retrieved 1970-01-01T00:00:00.000Z. Observed years: 2023, 2024.',
      },
    ],
  ]);
});

it('lists category values and hidden names while withholding private cells even with rows on', () => {
  const project = newProject(
    tableSpec([
      { City: 'Dallas', Private: 'private-value' },
      { City: 'Boston', Private: 'private-value' },
    ]),
  );
  const preview = buildSentPreview({
    project: { ...project, columns: { Private: { hidden: true } } },
    sendRows: true,
    connection: {
      state: 'connected',
      key: { provider: 'openai', remembered: false, label: 'masked' },
      model: 'example',
      models: [],
    },
    nativeMessages: [],
    request: 'Explain',
  });
  expect(preview.parts.filter(({ label }) => label === 'Columns')).toEqual([
    {
      label: 'Columns',
      text: 'City, text, 2 category values; Private, text, hidden (name and type only)',
    },
  ]);
  expect(preview.body).toBeDefined();
  expect(preview.body).not.toContain('private-value');
});
