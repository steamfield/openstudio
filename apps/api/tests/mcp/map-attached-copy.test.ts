/** Covers render_chart and check_chart drawing a saved map from an attached copy of its boundaries. */
import { afterEach, expect, test } from 'bun:test';
import { attachGeography } from '@openstudio/core/geography/attach';
import { UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';
import { saveChart } from '../../src/mcp/chart-target';
import {
  attachedChoropleth,
  cleanups,
  expectedSvg,
  FULL_CSV,
  regionsOf,
  STATES_CSV,
  stored,
  textOf,
  workspace,
} from './map.test-support';
import { MAP_CAPTIONS, STARTER_CHECK } from './map-loader.test-support';
import { expectedPNG } from './render.test-support';

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

test('render_chart and the write picture draw a saved map from an attached copy and leave the file byte for byte as it was', async () => {
  const { client, context, folder } = await workspace();
  const attached = await attachedChoropleth(FULL_CSV);
  await saveChart(context, 'chart-1', attached, { expectedRevision: null });
  const before = await stored(folder, 'chart-1');
  // The saved map as the editor opens it: OpenChart's element ids hash the spec, whose `geo` keys
  // come back in attach order, so the picture is compared with this rather than `attached`.
  const reopened = attachGeography(parseProject(before), await loadGeography('us-states'));

  const drawn = await client.callTool({
    name: 'render_chart',
    arguments: { id: 'chart-1', format: 'svg' },
  });
  expect({ content: drawn.content, isError: drawn.isError }).toEqual({
    content: [{ type: 'text', text: expectedSvg(reopened) }],
    isError: undefined,
  });
  expect(regionsOf(textOf(drawn)).length).toBe(51);
  expect(await stored(folder, 'chart-1')).toBe(before);

  const renamed = applyOperation(
    reopened,
    { name: 'document.rename', input: { title: 'Rates' } },
    context,
  );
  if (!renamed.ok) throw new Error(renamed.message);
  const changed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'document.rename', input: { title: 'Rates' } }],
    },
  });
  expect(changed.isError).toBeUndefined();
  const { image } = await expectedPNG(renamed.project, { width: 768, height: 500 });
  expect(changed.content.at(-1)).toEqual(image);
  const after = JSON.parse(await stored(folder, 'chart-1'));
  expect(after.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
});

test('check_chart reports a map from the attached copy: keyed rows raise no unmatched-key warning, an unmatched place does', async () => {
  const { client, context } = await workspace();
  const full = await attachedChoropleth(FULL_CSV);
  const partial = await attachedChoropleth(STATES_CSV);
  await saveChart(context, 'full', full, { expectedRevision: null });
  await saveChart(context, 'partial', partial, { expectedRevision: null });

  const report = 'Map showing 51 regions. 3 have quantitative data. Color ramp from 7.30 to 12.50.';
  const frames = MAP_CAPTIONS.map((caption) =>
    [
      caption,
      'title: "What does your data show?"; 1 line',
      'Legend: "Rate", "7.30", "9", "10", "11", "12.50", "No data"',
      'Map: 51 regions',
    ].join('\n'),
  );
  const check = async (id: string) => {
    const result = await client.callTool({ name: 'check_chart', arguments: { id, revision: 1 } });
    expect(result.isError).toBeUndefined();
    return result.content;
  };
  expect(await check('full')).toEqual([
    {
      type: 'text',
      text: [
        'Chart: full',
        'Revision: 1',
        report,
        ...frames.map((frame) => `${frame}\n${STARTER_CHECK}`),
        '3 source rows. 3 of 3 names matched. 3 regions with values.',
      ].join('\n\n'),
    },
  ]);
  expect(await check('partial')).toEqual([
    {
      type: 'text',
      text: [
        'Chart: partial',
        'Revision: 1',
        report,
        ...frames.map(
          (frame) => `${frame}\nMap warning: 1 data row(s) have no map key.\n${STARTER_CHECK}`,
        ),
        '4 source rows. 3 of 4 names matched. 3 regions with values.\n1 not matched (“Atlantis”). Fix them with map.assignRegion, or leave them off with map.ignorePlace.',
      ].join('\n\n'),
    },
  ]);
});

test('rows the author left off the map raise no warning, and a place still unmatched is counted alone', async () => {
  const { client, context } = await workspace();
  const csv = 'State,Rate\nTexas,12.5\nAtlantis,3\nOhio,7.3\nUnited States total,8\nLemuria,1';
  await saveChart(context, 'chart-1', await attachedChoropleth(csv), { expectedRevision: null });
  // The report measures the map at two sizes, and each size lists its warnings.
  const noKeyWarnings = (text: string) =>
    text
      .split('\n')
      .filter((line) => line.startsWith('Map warning: ') && line.includes('no map key'));

  const before = textOf(
    await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } }),
  );
  expect(noKeyWarnings(before)).toEqual(
    Array(2).fill('Map warning: 3 data row(s) have no map key.'),
  );

  const leftOff = textOf(
    await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'chart-1',
        image: false,
        operations: [
          {
            name: 'map.ignorePlace',
            input: { places: ['United States total', 'Lemuria'], ignored: true },
          },
        ],
      },
    }),
  );
  expect(noKeyWarnings(leftOff)).toEqual(
    Array(2).fill('Map warning: 1 data row(s) have no map key.'),
  );

  const allLeftOff = textOf(
    await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'chart-1',
        image: false,
        operations: [{ name: 'map.ignorePlace', input: { places: ['Atlantis'], ignored: true } }],
      },
    }),
  );
  expect(noKeyWarnings(allLeftOff)).toEqual([]);
  const checked = textOf(
    await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } }),
  );
  expect(noKeyWarnings(checked)).toEqual([]);
});
