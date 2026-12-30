/** Follow named marks through data edits and a saved table. */
import { chartProject } from '@openstudio/core/test/generate/charts';
import { channelSales, finishedBars } from '@openstudio/core/test/generate/data-changes';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { App } from '../../app/App';
import { paste } from '../../test/clipboard';
import {
  columnButton,
  goToStep,
  goToTab,
  preview,
  type Studio,
  select,
} from '../../test/data-step';
import { cell, editCell } from '../../test/grid';
import { expectUndo, readChartDocument } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { sectionHead } from '../../test/visualize-step';

async function reopen(studio: Studio) {
  await expect.element(studio.getByRole('banner').getByRole('status')).toHaveTextContent('Saved');
  await studio.rerender(<p>Reopening</p>);
  await expect.element(studio.getByText('Reopening')).toBeVisible();
  await studio.rerender(<App />);
  await expect.element(studio.getByRole('banner')).toBeVisible();
}

async function checkLine(studio: Studio, name: string) {
  await goToTab(studio, 'Refine');
  await expect.element(preview(studio).getByText('Goal', { exact: true })).toBeVisible();
  await expect
    .poll(
      () =>
        Array.from(preview(studio).element().getElementsByTagName('path')).filter(
          (path) =>
            path.getAttribute('stroke') === '#ff8800' && path.hasAttribute('stroke-dasharray'),
        ).length,
    )
    .toBe(1);
  await expect.element(sectionHead(studio, `Colors ${name} highlighted`)).toBeVisible();
  await expect.element(select(studio, `${name} line style`)).toHaveTextContent('Dashed');
  for (const channel of [name, 'Retail', 'Wholesale'])
    await expect
      .element(studio.getByRole('textbox', { name: `${channel} line width` }))
      .toBeVisible();
  await expect.element(preview(studio).getByText('$20.0', { exact: true })).toBeVisible();
  await expect
    .element(
      studio
        .getByRole('group', { name: /^Horizontal axis/ })
        .getByRole('checkbox', { name: 'Show axis' }),
    )
    .not.toBeChecked();
}

async function checkBar(studio: Studio, name: string) {
  await goToTab(studio, 'Refine');
  const bar = preview(studio).getByLabelText(new RegExp(`^${name}, ${name}:`));
  await expect.element(bar).toBeVisible();
  await expect
    .poll(() => bar.element().getElementsByTagName('path')[0]?.getAttribute('fill'))
    .toBe('#1b6ca8');
  await expect.element(preview(studio).getByText('New service', { exact: true })).toBeVisible();
  await expect.element(sectionHead(studio, `Colors ${name} highlighted`)).toBeVisible();
}

async function history(
  studio: Studio,
  label: string,
  before: () => Promise<void>,
  after: () => Promise<void>,
) {
  await expectUndo(studio, label);
  await after();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await before();
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await after();
  await reopen(studio);
  await after();
}

test('renaming a pasted Value keeps the highlighted dashed line', async () => {
  const studio = await renderStudio({ project: channelSales() });
  await checkLine(studio, 'Online');
  await goToStep(studio, 'Data');
  await columnButton(studio, 'Online').click();
  await studio.getByRole('menuitem', { name: /^Rename/ }).click();
  const dialog = studio.getByRole('dialog', { name: 'Rename Online' });
  await dialog.getByRole('textbox').fill('Web');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  await history(
    studio,
    'Rename Online to Web',
    () => checkLine(studio, 'Online'),
    () => checkLine(studio, 'Web'),
  );
});

test('correcting a pasted category keeps the highlighted bar and its note', async () => {
  const studio = await renderStudio({ project: finishedBars() });
  await checkBar(studio, 'Ohio');
  await goToStep(studio, 'Data');
  await editCell(studio, 'State', 1, 'Eastern');
  await history(
    studio,
    'Edit State, row 1',
    () => checkBar(studio, 'Ohio'),
    () => checkBar(studio, 'Eastern'),
  );
});

test('a saved Table returns to all three lines without asking to discard their design', async () => {
  const studio = await renderStudio({ project: channelSales() });
  await checkLine(studio, 'Online');
  await goToTab(studio, 'Chart type');
  const tile = (group: string, name: string) =>
    studio.getByRole('grid', { name: group, exact: true }).getByRole('row', { name, exact: true });
  const table = tile('Tables and maps', 'Table');
  await table.click();
  await expect.element(table).toHaveAttribute('aria-selected', 'true');
  await expectUndo(studio, 'Change chart type to Table');
  await reopen(studio);
  await tile('Lines and areas', 'Line').click();
  await history(
    studio,
    'Change chart type to Line',
    async () => {
      await goToTab(studio, 'Chart type');
      await expect.element(table).toHaveAttribute('aria-selected', 'true');
    },
    () => checkLine(studio, 'Online'),
  );
});

test.each(['current', 'legacy'])(
  'merging a highlighted category with Sum keeps its hand-picked bar color in a %s chart',
  async (version) => {
    const project = finishedBars();
    if (version === 'legacy') delete project.refineSettings?.picked;
    const studio = await renderStudio({ project });
    await checkBar(studio, 'Ohio');
    await goToStep(studio, 'Data');
    await editCell(studio, 'State', 1, 'Iowa');
    await studio.getByRole('button', { name: 'Sum', exact: true }).click();
    await history(
      studio,
      'Sum repeated categories',
      () => checkBar(studio, 'Ohio'),
      () => checkBar(studio, 'Iowa'),
    );
  },
);

test('a block paste merging grouped lines keeps the destination dash and the source width and color', async () => {
  const project = chartProject('line', {
    refine: 0,
    table: dataTable(
      [
        { Day: '2024-01-01', Region: 'East', Sales: 10 },
        { Day: '2024-02-01', Region: 'East', Sales: 15 },
        { Day: '2024-03-01', Region: 'South', Sales: 30 },
        { Day: '2024-04-01', Region: 'South', Sales: 12 },
        { Day: '2024-01-01', Region: 'West', Sales: 6 },
        { Day: '2024-04-01', Region: 'West', Sales: 19 },
      ],
      { roles: { labels: ['Day'], values: ['Sales'], groupBy: ['Region'] } },
    ),
    edits: [
      { name: 'colors.setHighlight', input: { values: ['East'], color: '#db2777' } },
      {
        name: 'lines.setSeriesStyle',
        input: { ref: 'series:East', lineStyle: 'dashed', strokeWidth: 4 },
      },
      { name: 'lines.setSeriesStyle', input: { ref: 'series:South', lineStyle: 'dotted' } },
    ],
  });
  const studio = await renderStudio({ project });
  const before = await readChartDocument(studio);
  await goToStep(studio, 'Data');
  const start = cell(studio, 'Region', 1);
  await start.click();
  await paste(await start.findElement(), 'South\nSouth');
  await expectUndo(studio, 'Paste 2 cells');
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText('South kept its line style (dotted) instead of East’s (dashed).', {
          exact: true,
        }),
    )
    .toBeVisible();
  await goToTab(studio, 'Refine');
  const merged = await readChartDocument(studio);
  expect(merged.seriesStyles).toEqual({ South: { lineStyle: 'dotted', strokeWidth: 4 } });
  await expect.element(sectionHead(studio, 'Colors South highlighted')).toBeVisible();
  await expect
    .poll(() =>
      Array.from(preview(studio).element().getElementsByTagName('path'))
        .filter((path) => path.getAttribute('stroke') === '#db2777')
        .map((path) => path.getAttribute('stroke-width')),
    )
    .toEqual(['4']);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readChartDocument(studio)).toEqual(before);
});
