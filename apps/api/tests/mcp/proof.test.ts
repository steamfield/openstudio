import { expect, test } from 'bun:test';
import { newProject } from '@openstudio/core/project';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { render } from './render.test-support';

test.each([
  ['automatic', undefined],
  ['authored', 630],
  ['capped', 1200],
] as const)(
  'check_chart identifies the delivered Phone SVG and PNG with %s height',
  async (kind, height) => {
    const { context, client } = await mcpClient({ era: 'modern', render });
    try {
      const project = newProject({
        ...structuredClone(revenueSpec),
        height,
        chromeLayout: 'grow',
        chrome: { title: 'A long heading that takes several lines on the narrowest export' },
      });
      const id = 'phone-size';
      await saveChart(context, id, project, { expectedRevision: null });
      const target = { id, revision: 1 };
      const checked = await client.callTool({ name: 'check_chart', arguments: target });
      const download = (format: string) =>
        client.callTool({ name: 'render_chart', arguments: { ...target, size: 'phone', format } });
      const svg = textOf(await download('svg'));
      const viewBox = /viewBox="0 0 320 ([\d.]+)"/.exec(svg);
      if (!viewBox) throw Error('Missing 320 px viewBox');
      const png = (await download('png')).content.at(-1);
      if (png?.type !== 'image') throw Error('Missing Phone PNG');
      const bytes = Buffer.from(png.data, 'base64');
      const width = bytes.readUInt32BE(16),
        pixels = bytes.readUInt32BE(20);
      if (kind === 'capped') expect(pixels).toBe(1568);
      const input = height === undefined ? '474.45 px (automatic height)' : `${height} px (fixed)`;
      const bounds = Number(viewBox[1]);
      expect(
        textOf(checked)
          .split('\n')
          .find((line) => line.startsWith('phone ')),
      ).toBe(
        `phone · Layout input 320 x ${input}. SVG 320 x ${bounds} px. Browser PNG at 1x 320 x ${Math.trunc(bounds)} px. MCP PNG ${width} x ${pixels} px.`,
      );
    } finally {
      await client.close();
    }
  },
);

test('check_chart labels estimated sizes as viewports if rendering is unavailable', async () => {
  const { context, client } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'estimate', newProject(structuredClone(revenueSpec)), {
      expectedRevision: null,
    });
    const result = await client.callTool({ name: 'check_chart', arguments: { id: 'estimate' } });
    const message = textOf(result);
    expect(message.split('\n\n')[2].split('\n')[0]).toBe(
      'Text widths are estimated. Sizes are check viewports only. File bounds are unavailable.',
    );
    expect(message).not.toMatch(/Browser PNG|MCP PNG|Layout input/);
  } finally {
    await client.close();
  }
});

test.each(['chart', 'map'])(
  'a %s with unresolved paint reports unavailable files for both widths',
  async (kind) => {
    const { context, client } = await mcpClient({ era: 'modern', render });
    try {
      const spec =
        kind === 'chart'
          ? revenueSpec
          : referencePatterns.find((pattern) => pattern.id === 'map')?.spec;
      if (!spec) throw Error('Missing map');
      const project = newProject({
        ...structuredClone(spec),
        width: 600,
        height: 360,
        theme: { colors: { background: 'var(--brand)' } },
      });
      const id = 'page-color';
      await saveChart(context, id, project, { expectedRevision: null });
      const checked = await client.callTool({
        name: 'check_chart',
        arguments: { id, revision: 1 },
      });
      const reason =
        'Static rendering cannot resolve /theme/colors/background ("var(--brand)"): a standalone file has no page CSS. Use a concrete color, a fallback such as var(--brand, #1b7fa3), or a theme role such as var(--oc-text).';
      expect(
        textOf(checked)
          .split('\n')
          .filter((line) => line.includes('Image unavailable.')),
      ).toEqual([
        `chart (600 x 360 px check viewport). Image unavailable. ${reason}`,
        `phone (320 x 360 px check viewport). Image unavailable. ${reason}`,
      ]);
    } finally {
      await client.close();
    }
  },
);
