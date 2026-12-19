import { expect, test } from 'bun:test';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';
import { clean, textOf } from '../helpers/mcp-results';
import { render } from './render.test-support';

const id = 'monthly';
test.each([
  ['unpinned', { stepId: 'zoom' }, 'Supply the chart id and revision from read_chart.'],
  [
    'stale',
    { stepId: 'zoom', revision: 9 },
    'The chart has changed. Read it again with read_chart.',
  ],
  [
    'unknown',
    { stepId: 'missing', revision: 1 },
    'missing · id · No destination has this ID. · Choose intro or a step ID from this sequence.',
  ],
  ['private', { stepId: 'zoom', revision: 1 }, 'Choose a sequence with visible data columns.'],
  [
    'no renderer',
    { stepId: 'zoom', revision: 1 },
    'Chart rendering is not available on this server.',
  ],
] as const)(
  'check_chart refuses the %s step request without a base report',
  async (kind, request, message) => {
    const { client, context } = await mcpClient({
      era: 'modern',
      ...(kind === 'no renderer' ? {} : { render }),
    });
    try {
      const project = { ...monthlyRates(), sequence: springSequence() };
      if (kind === 'private')
        project.sourceFields = { ...project.sourceFields, Region: { role: 'identity' } };
      await saveChart(context, id, project, { expectedRevision: null });
      const result = await client.callTool({ name: 'check_chart', arguments: { id, ...request } });
      expect(clean(result)).toEqual({ isError: true, content: [{ type: 'text', text: message }] });
    } finally {
      await client.close();
    }
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s checks a proposed step at both widths and leaves the chart untouched',
  async (era) => {
    const { client, context, store } = await mcpClient({ era, render });
    try {
      await saveChart(context, id, monthlyRates(), { expectedRevision: null });
      const before = await store.get(id);
      const request = {
        id,
        revision: 1,
        stepId: 'zoom',
        operations: [
          { name: 'document.rename', input: { title: 'What does your data show?' } },
          { name: 'sequence.set', input: { sequence: springSequence() } },
        ],
      };
      const result = await client.callTool({ name: 'check_chart', arguments: request });
      expect(textOf(result)).toBe(`Preview only. No changes saved.

Chart: monthly

Base revision: 1
Settled step "zoom" (SVG only).

Readers will see the starter title “What does your data show?”

chart · Layout input 768 x 480 px (fixed). SVG 768 x 480 px.

phone · Layout input 320 x 487.75 px (automatic height). SVG 320 x 507.35 px.`);
      expect(await store.get(id)).toEqual(before);
    } finally {
      await client.close();
    }
  },
);

test('check_chart measures the saved step against both rendered viewBoxes', async () => {
  const { client, context } = await mcpClient({ era: 'modern', render });
  try {
    await saveChart(
      context,
      id,
      { ...monthlyRates(), sequence: springSequence() },
      { expectedRevision: null },
    );
    const request = { id, revision: 1, stepId: 'focus' };
    const result = await client.callTool({ name: 'check_chart', arguments: request });
    expect(textOf(result)).toBe(`Chart: monthly

Revision: 1

Settled step "focus" (SVG only).

chart · Layout input 768 x 480 px (fixed). SVG 768 x 480 px.

phone · Layout input 320 x 487.75 px (automatic height). SVG 320 x 507.35 px.`);
    for (const size of ['chart', 'phone']) {
      const file = await client.callTool({
        name: 'render_chart',
        arguments: { ...request, size, format: 'svg' },
      });
      const svg = file.content.at(-1);
      if (svg?.type !== 'text') throw Error('Expected a settled SVG.');
      const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg.text);
      if (!box) throw Error('Missing viewBox');
      const caption = textOf(result)
        .split('\n')
        .find((line) => line.startsWith(`${size} ·`));
      if (!caption) throw Error('Missing settled dimensions');
      expect(caption).toEndWith(`SVG ${box[1]} x ${box[2]} px.`);
      expect(file.content[0]).toEqual({ type: 'text', text: caption });
    }
  } finally {
    await client.close();
  }
});

test('check_chart names the substitute font on a settled step', async () => {
  const { client, context } = await mcpClient({ era: 'modern', render });
  try {
    const project = { ...monthlyRates(), sequence: springSequence() };
    project.spec.theme = {
      ...project.spec.theme,
      fonts: { family: 'Missing Face, Roboto, sans-serif' },
      chrome: { title: { fontFamily: 'Missing Face, Roboto, sans-serif' } },
    };
    await saveChart(context, id, project, { expectedRevision: null });
    const result = await client.callTool({
      name: 'check_chart',
      arguments: { id, revision: 1, stepId: 'zoom' },
    });
    expect(textOf(result)).toBe(`Chart: monthly

Revision: 1

Settled step "zoom" (SVG only).

Drawn with Roboto in place of Missing Face.

chart · Layout input 768 x 480 px (fixed). SVG 768 x 480 px.

phone · Layout input 320 x 487.75 px (automatic height). SVG 320 x 507.35 px.`);
  } finally {
    await client.close();
  }
});
