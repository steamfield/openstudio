import { expect, test } from 'bun:test';
import { newProject, parseProject, type StudioProject } from '@openstudio/core/project';
import { formatReport } from '@openstudio/core/render-report/format';
import { measureFor } from '@openstudio/core/render-report/measure';
import { renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { saveChart } from '../../src/mcp/chart-target';
import { createRenderDeps } from '../../src/mcp/render';
import { writeResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { expectedPNG, fonts, render } from './render.test-support';

const project = newProject({
  ...structuredClone(revenueSpec),
  width: 500,
  height: 300,
  theme: { ...revenueSpec.theme, fonts: { family: 'Roboto' } },
});

// The revenue title wraps on Phone. A shorter title removes one line, changing
// both the SVG bounds and the rounded PNG pixels without changing the layout input.
const wrappedTitle =
  'phone · Layout input 320 x 300 px (fixed). SVG 320 x 350.3 px. Browser PNG at 1x 320 x 350 px. MCP PNG 640 x 701 px.';
const shortTitle =
  'phone · Layout input 320 x 300 px (fixed). SVG 320 x 326.15 px. Browser PNG at 1x 320 x 326 px. MCP PNG 640 x 652 px.';

function revenueReport(project: StudioProject, phone = wrappedTitle) {
  const report = renderReport(
    project,
    reportSizes(project),
    measureFor(project.spec, render.measure),
  );
  report.sizes[0].image =
    'chart · Layout input 500 x 300 px (fixed). SVG 500 x 345.9 px. Browser PNG at 1x 500 x 345 px. MCP PNG 1000 x 692 px.';
  report.sizes[1].image = phone;
  return report;
}

async function image(project: StudioProject) {
  return (await expectedPNG(project, { width: 500, height: 300 })).image;
}

test('write feedback preserves labels and notes before the measured report and exactly one PNG', async () => {
  const fixture = await mcpClient({ era: 'modern', render });
  try {
    const result = await writeResult(fixture.context, {
      id: 'chart-1',
      revision: 4,
      labels: ['Title changed', 'Legend hidden'],
      notes: ['Clarity theme'],
      project,
    });
    const report = formatReport(revenueReport(project));
    expect(report).not.toContain('Text widths are estimated.');
    expect(result).toEqual({
      content: [
        {
          type: 'text',
          text: `Title changed\n\nLegend hidden\n\nClarity theme\n\nChart: chart-1\n\nRevision: 4\n\nEditor: http://127.0.0.1/#/chart/chart-1\n\nFile: /tmp/example/charts/chart-1.studio.json\n\n${report}`,
        },
        await image(project),
      ],
    });
  } finally {
    await fixture.client.close();
  }
});

test.each(['change_chart', 'replace_data'] as const)(
  '%s includes a PNG by default and image false keeps the measured text',
  async (name) => {
    const fixture = await mcpClient({ era: 'legacy', render });
    try {
      await saveChart(fixture.context, 'chart-1', project, { expectedRevision: null });
      for (const include of [true, false]) {
        const args =
          name === 'change_chart'
            ? { operations: [{ name: 'document.rename', input: { title: 'Updated revenue' } }] }
            : { csv: 'year,company,revenue\n2023,Amazon,30\n2024,Amazon,40' };
        const result = await fixture.client.callTool({
          name,
          arguments: { id: 'chart-1', ...args, ...(!include ? { image: false } : {}) },
        });
        const record = await fixture.store.get('chart-1');
        if (!record) throw new Error('Missing chart');
        const saved = parseProject(record.body);
        const label = name === 'change_chart' ? 'Rename to “Updated revenue”' : 'Replace data';
        const report = revenueReport(saved, name === 'change_chart' ? shortTitle : wrappedTitle);
        expect({ content: result.content, isError: result.isError }).toEqual({
          content: [
            {
              type: 'text',
              text: `${label}\n\nChart: chart-1\n\nRevision: ${record.meta.revision}\n\nEditor: http://127.0.0.1/#/chart/chart-1\n\nFile: /tmp/example/charts/chart-1.studio.json\n\n${formatReport(report)}`,
            },
            ...(include ? [await image(saved)] : []),
          ],
          isError: undefined,
        });
      }
    } finally {
      await fixture.client.close();
    }
  },
);

test('create_chart inherits the measured report and PNG from writeResult', async () => {
  const fixture = await mcpClient({ era: 'modern', render });
  try {
    const result = await fixture.client.callTool({
      name: 'create_chart',
      arguments: { csv: 'name,value\nA,2\nB,4', title: 'Created' },
    });
    const record = await fixture.store.get('chart-1');
    if (!record) throw new Error('Missing created chart');
    const saved = parseProject(record.body);
    const report = [
      'Bar chart showing Created (2 data points)',
      '',
      'chart · Layout input 768 x 480 px (fixed). SVG 768 x 480 px. Browser PNG at 1x 768 x 480 px. MCP PNG 1536 x 960 px.',
      'title: "Created"; 1 line',
      'x axis: "0", "0.5", "1", "1.5", "2", "2.5", "3", "3.5", "4"',
      'y axis: "A", "B"',
      'Series "Series" #005f9a: 2 marks; labels 2 drawn, 0 hidden',
      'Legend: none',
      'Checks: none',
      '',
      'phone · Layout input 320 x 467.75 px (automatic height). SVG 320 x 467.75 px. Browser PNG at 1x 320 x 467 px. MCP PNG 640 x 936 px.',
      'title: "Created"; 1 line',
      'x axis: "0", "2", "4"',
      'y axis: "A", "B"',
      'Series "Series" #005f9a: 2 marks; labels 2 drawn, 0 hidden',
      'Legend: none',
      'Checks: none',
    ].join('\n');
    expect({ content: result.content, isError: result.isError }).toEqual({
      content: [
        {
          type: 'text',
          text: `Created Bar chart "Created"\n\nTheme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.\n\nShowing value by name.\n\nNo visible editor tab. Bring the chart forward or use list_charts and supply its ID.\n\nChart: chart-1\n\nRevision: 1\n\nEditor: http://127.0.0.1/#/chart/chart-1\n\nFile: /tmp/example/charts/chart-1.studio.json\n\n${report}`,
        },
        (await expectedPNG(saved, { width: 768, height: 480 })).image,
      ],
      isError: undefined,
    });
  } finally {
    await fixture.client.close();
  }
});

test('a missing font is reported once with the bundled fallback selected from its stack', async () => {
  const fixture = await mcpClient({ era: 'modern', render });
  try {
    const missing = structuredClone(project);
    missing.spec.theme = {
      ...missing.spec.theme,
      fonts: { family: 'Missing Face, Roboto, sans-serif' },
      chrome: { title: { fontFamily: 'Missing Face, Roboto, sans-serif' } },
    };
    await saveChart(fixture.context, 'chart-1', missing, { expectedRevision: null });
    const report = revenueReport(missing);
    report.fallbackFonts = [{ wanted: 'Missing Face', drawn: 'Roboto' }];
    const result = await fixture.client.callTool({
      name: 'check_chart',
      arguments: { id: 'chart-1' },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      content: [{ type: 'text', text: `Chart: chart-1\n\nRevision: 1\n\n${formatReport(report)}` }],
      isError: undefined,
    });
    const rendered = await fixture.client.callTool({
      name: 'render_chart',
      arguments: { id: 'chart-1' },
    });
    expect({ content: rendered.content, isError: rendered.isError }).toEqual({
      content: [
        { type: 'text', text: 'Drawn with Roboto in place of Missing Face.' },
        await image(missing),
      ],
      isError: undefined,
    });
    expect(formatReport(report).match(/Drawn with Roboto in place of Missing Face\./g)).toEqual([
      'Drawn with Roboto in place of Missing Face.',
    ]);
  } finally {
    await fixture.client.close();
  }
});

test('without render deps rendering refuses and writes retain estimated text only', async () => {
  const fixture = await mcpClient({ era: 'modern' });
  try {
    await saveChart(fixture.context, 'chart-1', project, { expectedRevision: null });
    const refused = await fixture.client.callTool({
      name: 'render_chart',
      arguments: { id: 'chart-1' },
    });
    expect({ content: refused.content, isError: refused.isError }).toEqual({
      content: [{ type: 'text', text: 'Chart rendering is not available on this server.' }],
      isError: true,
    });
    const result = await fixture.client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'chart-1',
        operations: [{ name: 'document.rename', input: { title: 'Estimated' } }],
      },
    });
    const record = await fixture.store.get('chart-1');
    if (!record) throw new Error('Missing chart');
    const saved = parseProject(record.body);
    const report = formatReport(renderReport(saved, reportSizes(saved)));
    expect(report.split('\n')[0]).toBe(
      'Text widths are estimated. Sizes are check viewports only. File bounds are unavailable.',
    );
    expect({ content: result.content, isError: result.isError }).toEqual({
      content: [
        {
          type: 'text',
          text: `Rename to “Estimated”\n\nChart: chart-1\n\nRevision: 2\n\nEditor: http://127.0.0.1/#/chart/chart-1\n\nFile: /tmp/example/charts/chart-1.studio.json\n\n${report}`,
        },
      ],
      isError: undefined,
    });
  } finally {
    await fixture.client.close();
  }
});

test('a viewport whose scaled side rounds to zero is a plain input refusal', async () => {
  const fixture = await mcpClient({ era: 'modern', render });
  try {
    await saveChart(fixture.context, 'chart-1', project, { expectedRevision: null });
    const result = await fixture.client.callTool({
      name: 'render_chart',
      arguments: {
        id: 'chart-1',
        size: { width: 16_384, height: 1 },
      },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      content: [
        {
          type: 'text',
          text: 'Choose image dimensions that remain at least 1 px per side after scaling.',
        },
      ],
      isError: true,
    });
    expect(fixture.records.filter(({ level }) => level === 'error')).toEqual([]);
  } finally {
    await fixture.client.close();
  }
});

test.each(['png', 'svg'] as const)(
  'invalid map geometry refuses %s with the compilation explanation',
  async (format) => {
    const { referencePatterns } = await import('@openstudio/core/samples/patterns');
    const pattern = referencePatterns.find(({ id }) => id === 'map');
    if (!pattern || !('type' in pattern.spec) || pattern.spec.type !== 'map')
      throw new Error('Missing map');
    const invalid = newProject(structuredClone(pattern.spec));
    if (!('type' in invalid.spec) || invalid.spec.type !== 'map') throw new Error('Expected map');
    invalid.spec.geo.features = {
      type: 'Topology',
      objects: {
        countries: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', id: 'A', arcs: [[0]] }],
        },
      },
      arcs: [
        [
          [0, 0],
          [1, 0],
          [0, 1],
          [0, 0],
        ],
      ],
    };
    invalid.spec.geo.objectKey = 'missing';
    const fixture = await mcpClient({ era: 'modern', render });
    try {
      await saveChart(fixture.context, 'chart-1', invalid, { expectedRevision: null });
      const report = renderReport(invalid, reportSizes(invalid), render.measure);
      if (!report.failure) throw new Error('Expected compilation refusal');
      const result = await fixture.client.callTool({
        name: 'render_chart',
        arguments: { id: 'chart-1', format },
      });
      expect({ content: result.content, isError: result.isError }).toEqual({
        content: [{ type: 'text', text: report.failure.message }],
        isError: true,
      });
      expect(fixture.records.filter(({ level }) => level === 'error')).toEqual([]);
    } finally {
      await fixture.client.close();
    }
  },
);

test('an unavailable title style font is reported once with a bundled body font', async () => {
  const fixture = await mcpClient({ era: 'modern', render });
  const styled = structuredClone(project);
  styled.spec.chrome = {
    ...styled.spec.chrome,
    title: { text: 'Styled title', style: { fontFamily: 'Missing Title, Roboto' } },
  };
  try {
    await saveChart(fixture.context, 'chart-1', styled, { expectedRevision: null });
    const report = revenueReport(styled, shortTitle);
    report.fallbackFonts = [{ wanted: 'Missing Title', drawn: 'Roboto' }];
    const result = await fixture.client.callTool({
      name: 'check_chart',
      arguments: { id: 'chart-1' },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      content: [{ type: 'text', text: `Chart: chart-1\n\nRevision: 1\n\n${formatReport(report)}` }],
      isError: undefined,
    });
  } finally {
    await fixture.client.close();
  }
});

test('a PNG viewport refusal preserves the saved revision, project and complete write report', async () => {
  const { applyOperation } = await import('@openstudio/core/operations/apply');
  const fixture = await mcpClient({ era: 'modern', render });
  const narrow = structuredClone(project);
  if ('type' in narrow.spec) throw new Error('Expected chart');
  narrow.spec.width = 0.1;
  const call: Parameters<typeof applyOperation>[1] = {
    name: 'document.rename',
    input: { title: 'Saved despite the picture' },
  };
  try {
    await saveChart(fixture.context, 'chart-1', narrow, { expectedRevision: null });
    const expected = applyOperation(narrow, call, fixture.context);
    if (!expected.ok) throw new Error(expected.message);
    const measured = revenueReport(expected.project, shortTitle);
    measured.sizes[0].image =
      'chart · Layout input 0.1 x 300 px (fixed). SVG 0.1 x 323.85 px. Browser PNG at 1x unavailable. MCP PNG unavailable.';
    const report = formatReport(measured);
    expect(report).not.toContain('Could not draw');
    const result = await fixture.client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [call] },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      content: [
        {
          type: 'text',
          text: `${expected.label}\n\nChart: chart-1\n\nRevision: 2\n\nEditor: http://127.0.0.1/#/chart/chart-1\n\nFile: /tmp/example/charts/chart-1.studio.json\n\n${report}\n\nThe chart was saved, but its picture could not be rendered: Choose image dimensions that remain at least 1 px per side after scaling.`,
        },
      ],
      isError: undefined,
    });
    const record = await fixture.store.get('chart-1');
    if (!record) throw new Error('Missing saved chart');
    expect({ revision: record.meta.revision, project: parseProject(record.body) }).toEqual({
      revision: 2,
      project: expected.project,
    });
    expect(fixture.records.filter(({ level }) => level === 'error')).toEqual([]);
  } finally {
    await fixture.client.close();
  }
});

test('a saved page CSS color keeps the write and names the paint the picture cannot resolve', async () => {
  const { applyOperation } = await import('@openstudio/core/operations/apply');
  const fixture = await mcpClient({ era: 'modern', render });
  // A project file can carry a CSS variable that only a page stylesheet defines.
  const branded = structuredClone(project);
  if ('type' in branded.spec) throw new Error('Expected chart');
  branded.spec.theme = {
    ...branded.spec.theme,
    colors: { categorical: ['var(--brand)', '#123456', '#654321', '#0b4c39', '#83628d'] },
  };
  const call: Parameters<typeof applyOperation>[1] = {
    name: 'document.rename',
    input: { title: 'Saved despite the picture' },
  };
  try {
    await saveChart(fixture.context, 'chart-1', branded, { expectedRevision: null });
    const expected = applyOperation(branded, call, fixture.context);
    if (!expected.ok) throw new Error(expected.message);
    const result = await fixture.client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [call] },
    });
    const reason =
      'Static rendering cannot resolve /theme/colors/categorical/0 ("var(--brand)"): a standalone file has no page CSS. Use a concrete color, a fallback such as var(--brand, #1b7fa3), or a theme role such as var(--oc-text).';
    const report = revenueReport(expected.project);
    report.sizes[0].image = `chart (500 x 300 px check viewport). Image unavailable. ${reason}`;
    report.sizes[1].image = `phone (320 x 300 px check viewport). Image unavailable. ${reason}`;
    expect({ content: result.content, isError: result.isError }).toEqual({
      content: [
        {
          type: 'text',
          text: `${expected.label}\n\nChart: chart-1\n\nRevision: 2\n\nEditor: http://127.0.0.1/#/chart/chart-1\n\nFile: /tmp/example/charts/chart-1.studio.json\n\n${formatReport(report)}\n\nThe chart was saved, but its picture could not be rendered: ${reason}`,
        },
      ],
      isError: undefined,
    });
    const record = await fixture.store.get('chart-1');
    if (!record) throw new Error('Missing saved chart');
    expect({ revision: record.meta.revision, project: parseProject(record.body) }).toEqual({
      revision: 2,
      project: expected.project,
    });
    expect(fixture.records.filter(({ level }) => level === 'error')).toEqual([]);
  } finally {
    await fixture.client.close();
  }
});

test('a rasterizer font failure keeps the successful write and logs its cause once', async () => {
  const { applyOperation } = await import('@openstudio/core/operations/apply');
  const damagedFonts = fonts.map((font) => ({ ...font, data: Uint8Array.from(font.data) }));
  const damaged = createRenderDeps(damagedFonts);
  // The measurer has decoded its faces; fail the independent PNG font decoder.
  damagedFonts[0].data = new Uint8Array();
  const fixture = await mcpClient({ era: 'modern', render: damaged });
  const call: Parameters<typeof applyOperation>[1] = {
    name: 'document.rename',
    input: { title: 'Saved with a rendering notice' },
  };
  try {
    await saveChart(fixture.context, 'chart-1', project, { expectedRevision: null });
    const expected = applyOperation(project, call, fixture.context);
    if (!expected.ok) throw new Error(expected.message);
    const result = await fixture.client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [call] },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      content: [
        {
          type: 'text',
          text: `${expected.label}\n\nChart: chart-1\n\nRevision: 2\n\nEditor: http://127.0.0.1/#/chart/chart-1\n\nFile: /tmp/example/charts/chart-1.studio.json\n\n${formatReport(revenueReport(expected.project, shortTitle))}\n\nThe chart was saved, but its picture could not be rendered. The server log has the details.`,
        },
      ],
      isError: undefined,
    });
    const saved = await fixture.store.get('chart-1');
    if (!saved) throw new Error('Missing saved chart');
    expect({ revision: saved.meta.revision, project: parseProject(saved.body) }).toEqual({
      revision: 2,
      project: expected.project,
    });
    expect(fixture.records.filter(({ level }) => level === 'error')).toEqual([
      {
        level: 'error',
        time: expect.any(String),
        msg: 'MCP image failed',
        requestId: expect.any(String),
        cause: {
          type: 'StaticFontError',
          name: 'StaticFontError',
          family: damagedFonts[0].family,
          message: `Font "${damagedFonts[0].family}": cannot load supplied font; check its bytes and descriptors.: supply nonempty WOFF2, WOFF, TTF or OTF bytes.`,
          stack: expect.any(String),
        },
      },
    ]);
  } finally {
    await fixture.client.close();
  }
});

test.each(BUILT_IN_THEMES.map((theme) => [theme.id, theme] as const))(
  'every font the built-in %s theme names is bundled, so nothing falls back',
  (_id, theme) => {
    const spec = { ...structuredClone(revenueSpec), theme: structuredClone(theme.config) };
    expect(render.fallbackFonts(spec)).toEqual([]);
  },
);

test.each(['width', 'height'])('the SDK refuses a render %s above 16,384', async (side) => {
  const fixture = await mcpClient({ era: 'modern' });
  try {
    const result = await fixture.client.callTool({
      name: 'render_chart',
      arguments: {
        size: { width: 400, height: 400, [side]: 100_000_000 },
      },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      content: [
        {
          type: 'text',
          text: `Input validation error: Invalid arguments for tool render_chart: size.${side}: Too big: expected number to be <=16384`,
        },
      ],
      isError: true,
    });
    expect(
      fixture.records.filter(({ event }) => event === 'mcp.tool').map(({ outcome }) => outcome),
    ).toEqual(['rejected']);
  } finally {
    await fixture.client.close();
  }
});
