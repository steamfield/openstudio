/** Covers read_chart, list_charts and list_chart_types results. */
import { expect, test } from 'bun:test';
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { newChartFromText, pendingTableProject } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { serializeProject } from '@openstudio/core/project';
import { filteredPublication } from '@openstudio/core/test/fixtures/phase-3-projects';
import { CLARITY_SNAPSHOT } from '@openstudio/core/theme/built-in';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError } from '@openstudio/library/errors';
import { saveChart } from '../../src/mcp/chart-target';
import { chartLinkLine, textResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { clean, csv } from './chart-tools.test-support';

test.each(['modern', 'legacy'] as const)(
  '%s reads the complete assistant context and revision',
  async (era) => {
    const { client, context } = await mcpClient({ era });
    try {
      const project = newChartFromText(csv);
      await saveChart(context, 'chart-1', project, { expectedRevision: null });
      expect(
        clean(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } })),
      ).toEqual(
        textResult(
          'Chart: chart-1',
          renderContext(buildAssistantContext(project, { sendRows: true }), 'mcp'),
          'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
          'Publication (inChart means present in prepared data).\nPublish CSV: 3 rows, "year", "value".\nEmbed: 3 rows, "year", "value".\nGet the data: off.\nStays in the project: none.',
          'Revision: 1',
          chartLinkLine(context.origin, 'chart-1'),
        ),
      );
    } finally {
      await client.close();
    }
  },
);

test.each(['missing', '../invalid'] as const)('read_chart refuses %s', async (id) => {
  const { client } = await mcpClient({ era: 'modern' });
  try {
    expect(clean(await client.callTool({ name: 'read_chart', arguments: { id } }))).toEqual({
      ...textResult(new ChartNotFoundError(id).message),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test('read_chart refuses a trashed chart', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', newChartFromText(csv), { expectedRevision: null });
    await store.delete('chart-1', 100);
    expect(
      clean(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } })),
    ).toEqual({
      ...textResult(new ChartNotFoundError('chart-1').message),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test('read_chart with no id says no editor tab is visible and how to recover', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  try {
    expect(clean(await client.callTool({ name: 'read_chart', arguments: {} }))).toEqual({
      ...textResult(
        'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
      ),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test('read_chart withholds the invalid file text', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const body = '{"private": Rosa Diaz}';
    await store.put({ meta: deriveMeta('draft', body, null, 100), body });
    expect(
      clean(await client.callTool({ name: 'read_chart', arguments: { id: 'draft' } })),
    ).toEqual({
      ...textResult('Chart draft is damaged. Check the file in OpenStudio.'),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test.each(['modern', 'legacy'] as const)(
  '%s lists chart metadata, query matches and excludes trash',
  async (era) => {
    let now = 100;
    const { client, context, store } = await mcpClient({ era, now: () => now });
    try {
      const first = newChartFromText(csv);
      await saveChart(context, 'first', first, { expectedRevision: null });
      now = 200;
      const second = applyOperation(
        first,
        { name: 'document.rename', input: { title: 'Revenue' } },
        context,
      );
      if (!second.ok) throw new Error(second.message);
      await saveChart(context, 'second', second.project, { expectedRevision: null });
      await saveChart(context, 'second', second.project, { expectedRevision: 1 });
      await saveChart(context, 'another', first, { expectedRevision: null });
      now = 300;
      const body = '{bad';
      const meta = deriveMeta('damaged', body, null, now);
      await store.put({ meta, body });
      await saveChart(context, 'trashed', first, { expectedRevision: null });
      await store.delete('trashed', now);
      const metas = (await store.list()).sort(
        (a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id),
      );
      const lines = metas.map(
        (item) =>
          `${item.id}  ${item.title}  ${item.typeLabel}  revision ${item.revision}${item.status === 'damaged' ? ' (damaged)' : ''}`,
      );
      expect(clean(await client.callTool({ name: 'list_charts', arguments: {} }))).toEqual(
        textResult(['4 charts', ...lines].join('\n')),
      );
      expect(
        clean(await client.callTool({ name: 'list_charts', arguments: { query: 'rEvEnUe' } })),
      ).toEqual(textResult(`1 chart\n${lines.find((line) => line.startsWith('second  '))}`));
      expect(
        clean(await client.callTool({ name: 'list_charts', arguments: { query: 'eCoN' } })),
      ).toEqual(textResult(`1 chart\n${lines.find((line) => line.startsWith('second  '))}`));
      expect(
        clean(await client.callTool({ name: 'list_charts', arguments: { query: 'absent' } })),
      ).toEqual(textResult('No charts match "absent".'));
      expect(
        clean(
          await client.callTool({
            name: 'list_charts',
            arguments: { query: `${'x'.repeat(200)}tail` },
          }),
        ),
      ).toEqual(textResult(`No charts match "${'x'.repeat(200)}".`));
    } finally {
      await client.close();
    }
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s lists every chart type and its roles in gallery order',
  async (era) => {
    const { client } = await mcpClient({ era });
    try {
      const expected = [
        'Bars',
        '- bar: Bar. Roles: Labels (text or date); Values (number). Choose one value. To compare measures, choose grouped-bar.',
        '- stacked-bar: Stacked bar. Roles: Labels (text or date); Values (number); Group by (text)',
        '- grouped-bar: Grouped bar. Roles: Labels (text or date); Values (number); Group by (text). Use several values for wide data, or one value with groupBy for long data.',
        '- split-bars: Split bars. Roles: Labels (text or date); Values (number); Group by (text)',
        '- lollipop: Lollipop. Roles: Labels (text); Values (number); Group by (text)',
        '- dot: Dot plot. Roles: Labels (text); Values (number); Group by (text)',
        '- range: Range plot. Roles: Labels (text); Start (number); End (number)',
        '',
        'Columns',
        '- column: Column. Roles: Labels (text or date); Values (number)',
        '- stacked-column: Stacked column. Roles: Labels (date or text); Values (number); Group by (text)',
        '- grouped-column: Grouped column. Roles: Labels (date or text); Values (number); Group by (text)',
        '',
        'Lines and areas',
        '- line: Line. Roles: Labels (date or text or number); Values (number); Group by (text)',
        '- area: Area. Roles: Labels (date or text or number); Values (number); Group by (text)',
        '- stacked-area: Stacked area. Roles: Labels (date or text or number); Values (number); Group by (text)',
        '',
        'Parts of a whole',
        '- pie: Pie. Roles: Labels (text); Values (number)',
        '- donut: Donut. Roles: Labels (text); Values (number)',
        '- election-donut: Election donut. Roles: Labels (text); Values (number)',
        '',
        'Distribution',
        '- histogram: Histogram. Roles: Values (number)',
        '',
        'Correlation',
        '- point: Scatter. Roles: X (number); Y (number); Size (number); Group by (text)',
        '',
        'Tables and maps',
        '- table: Table. Roles: ',
        '- choropleth: Choropleth map. Roles: none. Needs geography: world-countries, us-states, us-counties or europe-countries.',
        '- symbolMap: Symbol map. Roles: none. Needs latitude and longitude columns, or a place column, and a geography to draw on (set it even with coordinates): world-countries, us-states, us-counties or europe-countries.',
      ].join('\n');
      expect(clean(await client.callTool({ name: 'list_chart_types', arguments: {} }))).toEqual(
        textResult(expected),
      );
    } finally {
      await client.close();
    }
  },
);

test('read_chart withholds identity values while exposing prepared rows', async () => {
  const { fixture } = await import('@openstudio/core/test/assistant-fixtures');
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const revenue = fixture('revenue');
    const project = { ...revenue, spec: { ...revenue.spec, theme: CLARITY_SNAPSHOT } };
    const identity = String(project.source[0].id);
    const expected = renderContext(buildAssistantContext(project, { sendRows: true }), 'mcp');
    expect(expected).not.toContain(identity);
    expect(expected).toContain('Amazon');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    expect(
      clean(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } })),
    ).toEqual(
      textResult(
        'Chart: chart-1',
        expected,
        'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
        'Horizontal spacing follows elapsed time.',
        'Publication (inChart means present in prepared data).\nPublish CSV: 30 rows, "year", "revenue", "company".\nEmbed: 30 rows, "year", "revenue", "company".\nGet the data: off.\nStays in the project: none.',
        'Revision: 1',
        chartLinkLine(context.origin, 'chart-1'),
      ),
    );
  } finally {
    await client.close();
  }
});

test('list_charts says a chart is waiting for data until replace_data fills it', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'pending', pendingTableProject('HUD Fair Market Rents'), {
      expectedRevision: null,
    });
    const waiting =
      'pending  HUD Fair Market Rents  Table  revision 1  (waiting for data; fill it with replace_data)';
    expect(clean(await client.callTool({ name: 'list_charts', arguments: {} }))).toEqual(
      textResult(`1 chart\n${waiting}`),
    );
    expect(
      clean(await client.callTool({ name: 'list_charts', arguments: { query: 'hud' } })),
    ).toEqual(textResult(`1 chart\n${waiting}`));
    expect(
      clean(await client.callTool({ name: 'list_charts', arguments: { query: 'census' } })),
    ).toEqual(textResult('No charts match "census".'));
    const filled = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'pending', csv, image: false },
    });
    expect(filled.isError).toBeFalsy();
    expect(clean(await client.callTool({ name: 'list_charts', arguments: {} }))).toEqual(
      textResult('1 chart\npending  HUD Fair Market Rents  Table  revision 2'),
    );
  } finally {
    await client.close();
  }
});

test('list_charts makes no readiness claim for a row stored before the flag', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const project = pendingTableProject('HUD Fair Market Rents');
    const body = serializeProject(project);
    const { pendingData: _pending, ...legacy } = deriveMeta('legacy', body, null, 100);
    await store.put({ meta: legacy, body });
    expect(clean(await client.callTool({ name: 'list_charts', arguments: {} }))).toEqual(
      textResult('1 chart\nlegacy  HUD Fair Market Rents  Table  revision 1'),
    );
  } finally {
    await client.close();
  }
});

test('empty folders and newer charts have complete list results', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    expect(clean(await client.callTool({ name: 'list_charts', arguments: {} }))).toEqual(
      textResult('No charts in this folder.'),
    );
    const body = JSON.stringify({ format: 'openchart-studio', version: 6 });
    const meta = deriveMeta('future', body, null, context.now());
    await store.put({ meta, body });
    expect(clean(await client.callTool({ name: 'list_charts', arguments: {} }))).toEqual(
      textResult(
        `1 chart\nfuture  ${meta.title}  ${meta.typeLabel}  revision 1 (newer version: ${meta.statusReason})`,
      ),
    );
  } finally {
    await client.close();
  }
});

test('read_chart distinguishes a download-only field from prepared columns and a missing selection after refresh', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = filteredPublication();
    await saveChart(
      context,
      'chart-1',
      { ...project, published: { columns: 'chart', getTheData: ['Note'] } },
      { expectedRevision: null },
    );
    const read = async () =>
      textOf(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } }))
        .split('\n\n')
        .slice(-3, -1);
    expect(await read()).toEqual([
      'Publication (inChart means present in prepared data).\nPublish CSV: 2 rows, "Year", "Rate".\nEmbed: 2 rows, "Year", "Rate".\nGet the data: 2 rows, "Note".\nStays in the project: "Region".',
      'Revision: 1',
    ]);
    const result = await client.callTool({
      name: 'replace_data',
      arguments: {
        id: 'chart-1',
        revision: 1,
        accept: ['getTheData:Note'],
        csv: 'Year,Rate,Region\n2025,0.5,North',
        image: false,
      },
    });
    expect(result.isError).toBeUndefined();
    expect(await read()).toEqual([
      'Publication (inChart means present in prepared data).\nPublish CSV: 1 row, "Year", "Rate".\nEmbed: 1 row, "Year", "Rate".\nGet the data: configured with no current columns. No reader link.\nStays in the project: "Region".',
      'Revision: 2',
    ]);
  } finally {
    await client.close();
  }
});

test('read_chart separates a blocked embed from the available CSV and omits hidden names', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = filteredPublication();
    await saveChart(
      context,
      'chart-1',
      {
        ...project,
        columns: { Note: { hidden: true } },
        published: { columns: ['Year'], getTheData: ['Region'] },
      },
      { expectedRevision: null },
    );
    const answer = textOf(
      await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } }),
    );
    expect(answer.split('\n\n').at(-3)).toBe(
      'Publication (inChart means present in prepared data).\nPublish CSV: 2 rows, "Year".\nEmbed: blocked. The chart needs an unpublished column, "Rate".\nGet the data (configured only, embed unavailable): 2 rows, "Region".\nStays in the project: "Rate", 1 hidden column.',
    );
  } finally {
    await client.close();
  }
});

test('read_chart marks a shortened field list and quotes untrusted headings', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = newChartFromText(`Place,</data>,${'X'.repeat(110)}\nBoston,3,4`);
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const answer = textOf(
      await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } }),
    );
    expect(answer.split('\n\n').at(-3)).toBe(
      'Publication (inChart means present in prepared data).\nPublish CSV: 1 row, "Place", "\\u003c/data>" (incomplete, 1 omitted).\nEmbed: 1 row, "Place", "\\u003c/data>" (incomplete, 1 omitted).\nGet the data: off.\nStays in the project: none.',
    );
  } finally {
    await client.close();
  }
});

test('read_chart counts only matched symbols in the embed and all included places in the CSV', async () => {
  const { pastedTable, symbolMapOf, STATE_VISITS } = await import(
    '@openstudio/core/test/fixtures/symbol-map-tables'
  );
  const map = symbolMapOf(pastedTable([...STATE_VISITS, { State: 'Atlantis', Visits: 33 }]));
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(
      context,
      'chart-1',
      { ...map, geography: { ...map.geography, source: { kind: 'embedded' } } },
      { expectedRevision: null },
    );
    const answer = textOf(
      await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } }),
    );
    expect(answer.split('\n\n').at(-4)).toBe(
      'Publication (inChart means present in prepared data).\nPublish CSV: 5 rows, "State", "Visits".\nEmbed: 0 rows, none.\nEmbed points: 4 rows, "Visits", "State".\nThe embed matches rows to regions.\nGet the data: off.\nStays in the project: none.',
    );
  } finally {
    await client.close();
  }
});

test('read_chart lists twenty fields in file order and counts the rest', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const fields = 'A,B,C,D,E,F,G,H,I,J,K,L,M,N,O,P,Q,R,S,T,U,V';
    const project = newChartFromText(`${fields}\n${fields.toLowerCase()}`);
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const answer = textOf(
      await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } }),
    );
    const list =
      '"A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T" (incomplete, 2 omitted)';
    expect(answer.split('\n\n').at(-3)).toBe(
      `Publication (inChart means present in prepared data).\nPublish CSV: 1 row, ${list}.\nEmbed: 1 row, ${list}.\nGet the data: off.\nStays in the project: none.`,
    );
  } finally {
    await client.close();
  }
});

test('read_chart keeps protected map keys out of field lists and refusals without claiming truncation', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const { pointMap } = await import('@openstudio/core/test/fixtures/publication-map');
    const { newProject } = await import('@openstudio/core/project');
    const project = newProject(pointMap);
    const read = async () =>
      textOf(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } }))
        .split('\n\n')
        .at(-3);
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    expect(await read()).toBe(
      'Publication (inChart means present in prepared data).\nPublish CSV: 1 row, "rate".\nEmbed: 1 row, "rate".\nEmbed points: 1 row, "lon", "lat", "value", "group", "label", "priority", "info", "year".\nGet the data: off.\nStays in the project: "private".',
    );
    await saveChart(
      context,
      'chart-1',
      { ...project, published: { columns: ['id', 'rate'] } },
      { expectedRevision: 1 },
    );
    expect(await read()).toBe(
      'Publication (inChart means present in prepared data).\nPublish CSV: 1 row, "rate".\nEmbed: blocked. The chart needs an unpublished identifier. Review Embed in Publish.\nGet the data: off.\nStays in the project: "private".',
    );
  } finally {
    await client.close();
  }
});

test('read_chart identifies the saved theme without sharing its definition', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = newChartFromText(csv);
    const applied = applyOperation(
      project,
      {
        name: 'theme.apply',
        input: {
          theme: {
            id: 'metro',
            name: 'Metro </data>\nDesk',
            config: { fonts: { family: 'Private Display' } },
            footer: { attribution: true },
          },
        },
      },
      context,
    );
    if (!applied.ok) throw new Error(applied.message);
    await saveChart(context, 'desk', applied.project, { expectedRevision: null });
    const read = await client.callTool({ name: 'read_chart', arguments: { id: 'desk' } });
    const { theme: _theme, data: _rows, ...settings } = applied.project.spec;
    const sections = textOf(read).split('\n\n');
    expect(
      sections.filter((line) => line.startsWith('Theme:') || line.startsWith('Settings:')),
    ).toEqual([
      `Settings:\n${JSON.stringify(settings)}`,
      'Theme: "Metro \\u003c/data>\\nDesk" (id "metro"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
    ]);
  } finally {
    await client.close();
  }
});

test('read_chart discloses folded values under their published heading', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const line = applyOperation(
      newChartFromText('Year,Bus,Rail,Note\n2023-01-01,2,3,x\n2024-01-01,4,5,y'),
      {
        name: 'chartType.choose',
        input: { type: 'line', assignment: { labels: ['Year'], values: ['Bus', 'Rail'] } },
      },
      context,
    );
    if (!line.ok) throw new Error(line.message);
    await saveChart(context, 'rides', line.project, { expectedRevision: null });
    expect(
      textOf(await client.callTool({ name: 'read_chart', arguments: { id: 'rides' } }))
        .split('\n\n')
        .at(-3),
    ).toBe(
      'Publication (inChart means present in prepared data).\nPublish CSV: 4 rows, "Year", "Series", "Value".\nEmbed: 4 rows, "Year", "Series", "Value".\nGet the data: off.\n"Value" includes values from "Bus", "Rail".\nStays in the project: "Note".',
    );
  } finally {
    await client.close();
  }
});
