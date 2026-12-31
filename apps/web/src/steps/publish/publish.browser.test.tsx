import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { newChartFromText } from '@openstudio/core/new-chart';
import { stockPerformance } from '@openstudio/core/samples/data/index';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { applyOk } from '@openstudio/core/test/fixtures/operation-assertions';
import { csvParseRows } from 'd3-dsv';
import { expect, onTestFinished, test, vi } from 'vitest';
import { editorOver } from '../../charts/geography-editor.test-support';
import type { CommandDeps } from '../../editor/commands/commands';
import {
  downloadCurrentEmbed,
  downloadData,
  exportImage,
  testCurrentEmbed,
} from '../../editor/commands/downloads';
import { downloadPrepared } from '../../editor/commands/prepared-download';
import { choose, goToTab, importData, openPublishedData, select } from '../../test/data-step';
import { captureProjectDownload } from '../../test/document-menu';
import { stepLink as step } from '../../test/fixtures/editor-controls';
import { editCell, expectCell } from '../../test/grid';
import { removeStep } from '../../test/recipe-controls';
import { typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { openSample, preview } from '../../test/visualize-step';

test.each([500, 700])('Publish reports only points outside range maximum %i', async (maximum) => {
  const studio = await renderStudio();
  await typeNumber(studio, 'Range maximum', String(maximum));
  await step(studio, /^Publish(, \d+ checks?)?$/).click();
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const row = checks(studio).getByText('3 points fall outside the Y axis.', { exact: true });
  if (maximum === 500) {
    await expect.element(row).toBeVisible();
    await expect
      .element(checks(studio).getByText('Data · At 768 px', { exact: true }))
      .toBeVisible();
    await expect
      .element(studio.getByRole('button', { name: 'Checks 1 open', exact: true }))
      .toBeVisible();
  } else await expect.element(row).not.toBeInTheDocument();
});

type Studio = Awaited<ReturnType<typeof renderStudio>>;

const TABLE_COLUMNS = ['ticker', 'name', 'sector', 'price', 'ytdChange', 'trend'] as const;

function checks(studio: Studio) {
  return studio.getByRole('region', { name: 'Checks', exact: true });
}

function formats(studio: Studio) {
  return studio.getByRole('radiogroup', { name: 'Format', exact: true });
}

async function publishTable(studio: Studio) {
  await step(studio, 'Data').click();
  await openSample(studio, 'The details matter');
  await step(studio, /^Publish(, \d+ checks?)?$/).click();
}

test('Edit chart title focuses Title after the suggested Bar switches to authoring mode', async () => {
  const table = newChartFromText('Branch,Loans\nLake,5000\nCentral,8700\nValley,2700');
  const studio = await renderStudio({
    hash: '#/publish',
    project: applyOk(table, 'chartType.applyFirstSuggestion', {}).project,
  });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await checks(studio).getByRole('button', { name: 'Edit chart title', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Title', exact: true })).toHaveFocus();
});

test('Publish sends a starter title to the Title field and accepts a deliberately blank title', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: newChartFromText('County,Trips\nAlameda,8\nButte,12'),
  });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const warning = checks(studio).getByText(
    'Readers will see the starter title “What does your data show?”',
    { exact: true },
  );
  await expect.element(warning).toBeVisible();
  await expect.element(step(studio, /^Publish/)).toHaveAccessibleName('Publish, 1 check');
  await expect.element(checks(studio).getByText('1 open', { exact: true })).toBeVisible();
  await openPublishedData(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Download data', exact: true }))
    .toBeEnabled();
  await studio.getByRole('link', { name: /^Publish/ }).click();
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await checks(studio).getByRole('button', { name: 'Edit chart title', exact: true }).click();
  const title = studio.getByRole('textbox', { name: 'Title', exact: true });
  await expect.element(title).toHaveFocus();
  await expect.element(title).toHaveValue('What does your data show?');
  // Leaving the question in place keeps the same part selected on the next visit.
  await step(studio, /^Publish/).click();
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await checks(studio).getByRole('button', { name: 'Edit chart title', exact: true }).click();
  await expect.element(title).toHaveFocus();
  await title.fill('');
  await step(studio, /^Publish/).click();
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect.element(checks(studio).getByText('0 open', { exact: true })).toBeVisible();
  await expect.element(warning).not.toBeInTheDocument();
});

test('the Publish deep link shows the Checks heading with PNG selected for a chart', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await expect
    .element(step(studio, /^Publish(, \d+ checks?)?$/))
    .toHaveAttribute('aria-current', 'step');
  await expect.element(checks(studio).getByRole('heading', { name: /^Checks/ })).toBeVisible();
  await expect
    .element(formats(studio).getByRole('radio', { name: 'PNG', exact: true }))
    .toBeChecked();
});

test('the Publish link and checks agree after resizing the edited chart from Desktop to Phone', async () => {
  const studio = await renderStudio();
  const publish = step(studio, /^Publish(, \d+ checks?)?$/);
  await expect.element(publish).toHaveAccessibleName('Publish');
  const widths = studio.getByRole('radiogroup', { name: 'Preview width' });

  await step(studio, 'Data').click();
  await editCell(studio, 'revenue', 1, '');
  await expect.element(publish).toHaveAccessibleName('Publish, 1 check');
  await publish.click();

  const paper = await studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .findElement();
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const missingRevenue = checks(studio)
    .getByRole('listitem')
    .filter({ hasText: /^1 observation has no revenue\./ });
  for (const name of ['Desktop', 'Phone']) {
    await widths.getByText(name, { exact: true }).click();
    await expect.element(widths.getByRole('radio', { name, exact: true })).toBeChecked();
    if (name === 'Phone') await expect.poll(() => paper.clientWidth).toBe(320);
    const context = `warning · author · At ${paper.clientWidth} px`;
    await expect.element(missingRevenue.getByText(context, { exact: true })).toBeVisible();
    await expect.element(checks(studio).getByText('1 open', { exact: true })).toBeVisible();
    await expect.element(publish).toHaveAccessibleName('Publish, 1 check');
  }
});

test('table checks explain the review scope and count zero open checks', async () => {
  const studio = await renderStudio();
  await publishTable(studio);
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect.element(checks(studio).getByText('0 open', { exact: true })).toBeVisible();
  const item = checks(studio).getByRole('listitem');
  await expect.element(item).toBeVisible();
  await expect
    .element(
      item.getByText(
        'Check this map or table at each preview size and try navigating it with the keyboard.',
      ),
    )
    .toBeVisible();
  await expect.element(item.getByText(/^Needs context · default · At \d+ px$/)).toBeVisible();
});

test.each(['JPG', 'WebP'])(
  'charts offer every format, and a table falls back from %s to PNG with JPG and WebP disabled',
  async (format) => {
    const studio = await renderStudio({ hash: '#/publish' });
    const radios = formats(studio).getByRole('radio');
    await expect.element(radios).toHaveLength(4);
    for (const name of ['PNG', 'SVG', 'JPG', 'WebP'])
      await expect.element(formats(studio).getByRole('radio', { name, exact: true })).toBeEnabled();

    await formats(studio).getByText(format, { exact: true }).click();
    await choose(studio, 'Size', 'Social card');
    await expect
      .element(formats(studio).getByRole('radio', { name: format, exact: true }))
      .toBeChecked();
    await expect.element(select(studio, 'Size')).toHaveTextContent('Social card');
    await goToTab(studio, 'Chart type');
    await studio
      .getByRole('grid', { name: 'Tables and maps', exact: true })
      .getByRole('row', { name: 'Table', exact: true })
      .click();

    await step(studio, /^Publish(, \d+ checks?)?$/).click();
    await expect.element(select(studio, 'Size')).toHaveTextContent('Chart size');
    await expect.element(radios).toHaveLength(4);
    for (const [index, name] of ['PNG', 'SVG', 'JPG', 'WebP'].entries())
      await expect.element(radios.nth(index)).toHaveAccessibleName(name);
    for (const name of ['PNG', 'SVG'])
      await expect.element(formats(studio).getByRole('radio', { name, exact: true })).toBeEnabled();
    for (const name of ['JPG', 'WebP'])
      await expect
        .element(formats(studio).getByRole('radio', { name, exact: true }))
        .toBeDisabled();
    await expect
      .element(formats(studio).getByRole('radio', { name: 'PNG', exact: true }))
      .toBeChecked();
  },
);

test('table CSV export hands every column and row to the browser', async () => {
  const studio = await renderStudio();
  await publishTable(studio);
  const files: { name: string; text: Promise<string> }[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, text: fetch(this.href).then((response) => response.text()) });
  });
  onTestFinished(() => {
    click.mockRestore();
  });
  await openPublishedData(studio);
  const exportButton = studio.getByRole('button', { name: 'Download data', exact: true });
  await expect.element(exportButton).toBeEnabled();
  await exportButton.click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText('Your CSV export is ready.', { exact: true }),
    )
    .toBeVisible();
  expect(files.map(({ name }) => name)).toEqual(['a-closer-look-at-company-performance.csv']);
  const [header, ...rows] = csvParseRows(await files[0].text);
  expect(header, 'CSV header').toEqual(TABLE_COLUMNS);
  expect(rows, 'CSV rows').toEqual(
    stockPerformance.data.map((row) => TABLE_COLUMNS.map((column) => String(row[column]))),
  );
});

for (const slices of [14, 6]) {
  test(`Publish ${slices === 14 ? 'lists “14 series compete for color…” for a 14-slice pie' : 'does not flag six pie slices as competing for color'}`, async () => {
    const studio = await renderStudio();
    const rows = Array.from({ length: slices }, (_, index) => `Category ${index + 1},${index + 1}`);
    await importData(studio, `Category,Value\n${rows.join('\n')}`);
    await goToTab(studio, 'Chart type');
    await studio
      .getByRole('grid', { name: 'Parts of a whole', exact: true })
      .getByRole('row', { name: 'Pie', exact: true })
      .click();
    await expect
      .element(
        studio
          .getByRole('grid', { name: 'Parts of a whole', exact: true })
          .getByRole('row', { name: 'Pie', exact: true }),
      )
      .toHaveAttribute('aria-selected', 'true');
    await step(studio, /^Publish(, \d+ checks?)?$/).click();
    await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
    const crowded = checks(studio).getByText(/^\d+ series compete for color\./);
    const checkRows = checks(studio).getByRole('listitem');
    const starter = 'Readers will see the starter title “What does your data show?”';
    const advice = 'Alt text is automatic. Write one in Annotate.';
    const expected =
      slices === 14
        ? [
            starter,
            '14 series compete for color. Highlight an authored focus or use small multiples.',
            advice,
          ]
        : [starter, advice];
    await expect.element(checkRows).toHaveLength(expected.length);
    for (const [index, text] of expected.entries())
      await expect.element(checkRows.nth(index).getByText(text, { exact: true })).toBeVisible();
    if (slices === 6) await expect.element(crowded).not.toBeInTheDocument();
    await expect
      .element(checks(studio).getByText(slices === 14 ? '2 open' : '1 open', { exact: true }))
      .toBeVisible();
    await expect
      .element(step(studio, /^Publish/))
      .toHaveAccessibleName(slices === 14 ? 'Publish, 2 checks' : 'Publish, 1 check');
  });
}

test('Publish routes a stale chart to its broken filter and restores the controls after repair', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: brokenFilterChart() });
  const warning = studio.getByText('Showing previous data', { exact: true });
  await expect.element(warning).toBeVisible();
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const actions = ['Export image', 'Download embed', 'Test locally'].map((name) =>
    studio.getByRole('button', { name, exact: true }),
  );
  for (const action of actions) await expect.element(action).toBeDisabled();
  await studio.getByRole('button', { name: 'Review filter', exact: true }).click();
  await expect
    .element(studio.getByText('Broken: Region is missing', { exact: true }))
    .toBeVisible();
  await expect.element(warning).toBeVisible();
  await studio.getByRole('button', { name: 'Download', exact: true }).click();
  for (const format of ['CSV', 'JSON']) {
    await expect
      .element(studio.getByRole('menuitem', { name: `Prepared data as ${format}` }))
      .toBeDisabled();
    await expect
      .element(studio.getByRole('menuitem', { name: `Source data as ${format}` }))
      .toBeEnabled();
  }
  await studio.userEvent.keyboard('{Escape}');
  await openPublishedData(studio);
  await expect.element(studio.getByRole('button', { name: 'Download data' })).toBeDisabled();
  await removeStep(studio, 'Filtered: Region = West');
  await expect.element(warning).not.toBeInTheDocument();
  await step(studio, /^Publish/).click();
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  for (const action of actions) await expect.element(action).toBeEnabled();
  await openPublishedData(studio);
  await expect.element(studio.getByRole('button', { name: 'Download data' })).toBeEnabled();
});

const STALE_REFUSAL =
  'Showing previous data. Filter needs Region. Repair the recipe before using these rows.';

test('Undo of the repair brings back the warning and disables every reader export', async () => {
  const studio = await renderStudio({ hash: '#/data', project: brokenFilterChart() });
  const warning = studio.getByText('Showing previous data', { exact: true });
  await openPublishedData(studio);
  await expect.element(studio.getByRole('button', { name: 'Download data' })).toBeDisabled();
  await removeStep(studio, 'Filtered: Region = West');
  await expect.element(warning).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(warning).toBeVisible();
  await step(studio, /^Publish/).click();
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  for (const name of ['Export image', 'Download embed', 'Test locally'])
    await expect.element(studio.getByRole('button', { name, exact: true })).toBeDisabled();
});

test.each([
  ['CSV', downloadData],
  ['image', exportImage],
  // Try again resends the options and width of the failed attempt.
  ['image retry', (deps: CommandDeps) => exportImage(deps, DEFAULT_IMAGE_OPTIONS, 640)],
  ['embed', downloadCurrentEmbed],
  ['local test', testCurrentEmbed],
] as const)(
  '%s refuses a stale snapshot even without the Publish controls',
  async (_name, command) => {
    const files = captureProjectDownload();
    const { deps, state } = editorOver(brokenFilterChart());
    expect(await command(deps)).toEqual({ tone: 'warning', message: STALE_REFUSAL });
    expect(files).toEqual([]);
    expect(state().exporting).toBe(false);
  },
);

test.each(['csv', 'json'] as const)(
  'prepared %s refuses a stale snapshot in the notice row without a file',
  (format) => {
    const files = captureProjectDownload();
    const { deps, state } = editorOver(brokenFilterChart());
    downloadPrepared(deps, format);
    expect(files).toEqual([]);
    expect(state().notice).toEqual({ tone: 'warning', message: STALE_REFUSAL, source: 'command' });
  },
);

test('a broken recipe pauses Publish checks and the reader row count', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: brokenFilterChart() });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect.element(checks(studio).getByRole('button', { name: 'Checks Paused' })).toBeVisible();
  await expect
    .element(
      checks(studio).getByText(
        'Repair the recipe to check the chart and see which rows readers will receive.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(checks(studio).getByText(/What leaves with the chart/))
    .not.toBeInTheDocument();
});

test.each(['Image', 'Embed', 'Checks'])(
  'Go to %s reopens the collapsed export and focuses its heading',
  async (title) => {
    const studio = await renderStudio({ hash: '#/publish' });
    const navigation = studio.getByRole('navigation', { name: 'Publish options' });
    const heading = studio.getByRole('button', {
      name: title === 'Checks' ? /^Checks/ : title,
      exact: true,
    });
    if (title === 'Image') await heading.click();
    await expect.element(heading).toHaveAttribute('aria-expanded', 'false');
    const jump = navigation.getByRole('button', { name: `Go to ${title}` });
    (await jump.findElement()).focus();
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(heading).toHaveFocus();
    await expect.element(heading).toHaveAttribute('aria-expanded', 'true');
  },
);

test('Undo on Data clears the Publish check for the missing value it restored', async () => {
  const studio = await renderStudio();
  const publish = step(studio, /^Publish/);
  await step(studio, 'Data').click();
  await editCell(studio, 'revenue', 1, '');
  await publish.click();
  await expect.element(publish).toHaveAccessibleName('Publish, 1 check');
  await step(studio, 'Data').click();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectCell(studio, 'revenue', 1, '280');
  await expect.element(publish).toHaveAccessibleName('Publish');
  await publish.click();
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect.element(checks(studio).getByText('0 open', { exact: true })).toBeVisible();
});

test('Data counts a blanked value on top of a check that is already open, as Visualize does', async () => {
  const studio = await renderStudio();
  const publish = step(studio, /^Publish/);
  await typeNumber(studio, 'Range maximum', '500');
  await expect.element(publish).toHaveAccessibleName('Publish, 1 check');
  await step(studio, 'Data').click();
  await editCell(studio, 'revenue', 1, '');
  await expect.element(publish).toHaveAccessibleName('Publish, 2 checks');
  await step(studio, 'Visualize').click();
  await expect.element(preview(studio).getByRole('img').first()).toBeVisible();
  await expect.element(publish).toHaveAccessibleName('Publish, 2 checks');
  await step(studio, 'Data').click();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectCell(studio, 'revenue', 1, '280');
  await expect.element(publish).toHaveAccessibleName('Publish, 1 check');
});

test('Checks counts one missing Day and keeps the plural for two', async () => {
  // Two missing dates in the same series would also repeat a time coordinate.
  const table = newChartFromText(
    'Day,Store,Sales\n2024-01-01,East,12\n2024-01-02,East,20\n2024-01-02,West,15\n2024-01-03,West,30\n2024-01-04,East,16\n2024-01-04,West,25',
  );
  const line = applyOk(table, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Day'], values: ['Sales'], groupBy: ['Store'] },
  }).project;
  const project = applyOk(line, 'text.set', { key: 'title', text: 'Daily sales' }).project;
  const studio = await renderStudio({ project, hash: '#/data' });
  for (const [row, warning] of [
    [2, '1 observation has no Day.'],
    [3, '2 observations have no Day.'],
  ] as const) {
    await editCell(studio, 'Day', row, '');
    await expectCell(studio, 'Day', row, '');
    await step(studio, /^Publish/).click();
    await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
    const message = `${warning} Missing values are not zero; explain omissions or gaps in the methodology.`;
    await expect.element(checks(studio).getByText(message, { exact: true })).toBeVisible();
    await step(studio, 'Data').click();
  }
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(step(studio, /^Publish/)).toHaveAccessibleName('Publish');
});
