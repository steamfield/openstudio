/** Covers render_chart and check_chart drawing a saved map from an attached copy of its boundaries. */
import { afterEach, expect, test } from 'bun:test';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import { attachGeography } from '@openstudio/core/geography/attach';
import { UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject } from '@openstudio/core/project';
import { formatReport } from '@openstudio/core/render-report/format';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { loadGeography } from '@openstudio/geography/load';
import { saveChart } from '../../src/mcp/chart-target';
import { measuredReport, pngResult } from '../../src/mcp/render';
import {
  attachedChoropleth,
  cleanups,
  expectedSvg,
  FULL_CSV,
  regionsOf,
  render,
  STATES_CSV,
  stored,
  textOf,
  workspace,
} from './map.test-support';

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
  const picture = (changed.content as { type: string }[]).at(-1);
  expect(picture).toEqual(
    await pngResult(
      render,
      imageSpec(renamed.project.spec, DEFAULT_IMAGE_OPTIONS),
      reportSizes(renamed.project)[0],
      false,
    ),
  );
  const after = JSON.parse(await stored(folder, 'chart-1'));
  expect(after.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
});

test('check_chart reports a map from the attached copy: keyed rows raise no unmatched-key warning, an unmatched place does', async () => {
  const { client, context } = await workspace();
  const full = await attachedChoropleth(FULL_CSV);
  const partial = await attachedChoropleth(STATES_CSV);
  await saveChart(context, 'full', full, { expectedRevision: null });
  await saveChart(context, 'partial', partial, { expectedRevision: null });

  const fullReport = textOf(
    await client.callTool({ name: 'check_chart', arguments: { id: 'full' } }),
  );
  expect(fullReport).toBe(
    [
      'Chart: full',
      'Revision: 1',
      formatReport(measuredReport(full, render)),
      'Matched 3 of 3 places; 0 not matched; 0 matching more than one region.',
    ].join('\n\n'),
  );
  expect(
    fullReport
      .split('\n')
      .filter((line) => line.startsWith('Map warning: ') && line.includes('no map key')),
  ).toEqual([]);
  expect(fullReport).toContain('Map: 51 regions');

  const partialReport = textOf(
    await client.callTool({ name: 'check_chart', arguments: { id: 'partial' } }),
  );
  expect(partialReport).toBe(
    [
      'Chart: partial',
      'Revision: 1',
      formatReport(measuredReport(partial, render)),
      'Matched 3 of 4 places; 1 not matched (“Atlantis”); 0 matching more than one region. Fix them with map.assignRegion, or leave them off with map.ignorePlace.',
    ].join('\n\n'),
  );
  expect(partialReport).toContain('Map warning: 1 data row(s) have no map key.');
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
