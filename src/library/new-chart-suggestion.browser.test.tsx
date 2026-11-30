/** New charts apply a first suggestion only to imported tabular data. */
import { expect, test } from 'vitest';
import { referencePatterns } from '../samples/patterns';
import { choose, downloadProject, openImport } from '../test/data-step';
import { expectCell } from '../test/grid';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const rows =
  'year,company,revenue\n2021,Apple,10\n2021,Microsoft,20\n2022,Apple,12\n2022,Microsoft,22\n2023,Apple,14\n2023,Microsoft,24';

async function pasteNew(studio: Studio, text: string) {
  await studio.getByRole('textbox', { name: 'Or paste data' }).fill(text);
  await studio.getByRole('button', { name: 'Create chart' }).click();
}

async function expectLineAndUndo(studio: Studio) {
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Line');
  const project = await downloadProject(studio);
  expect(project.chartType).toBe('line');
  expect(project.spec.encoding).toMatchObject({
    x: { field: 'year' },
    y: { field: 'revenue' },
    color: { field: 'company' },
  });
  await undo.click();
  const restored = await downloadProject(studio);
  expect(restored.chartType).toBe('table');
  expect(restored.spec.type).toBe('table');
  expect(
    restored.source.map(
      ({ year, company, revenue }: { year: string; company: string; revenue: string }) => [
        String(year),
        company,
        String(revenue),
      ],
    ),
  ).toEqual([
    ['2021', 'Apple', '10'],
    ['2021', 'Microsoft', '20'],
    ['2022', 'Apple', '12'],
    ['2022', 'Microsoft', '22'],
    ['2023', 'Apple', '14'],
    ['2023', 'Microsoft', '24'],
  ]);
  await expect.element(undo).toBeDisabled();
}

test('pasting year, company and revenue opens a line grouped by company; Undo shows the table', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await pasteNew(studio, rows);
  await expectLineAndUndo(studio);
});

test('uploading year, company and revenue opens a line grouped by company; Undo shows the table', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const chooser = await studio.getByRole('button', { name: 'Choose a file' }).findElement();
  const transfer = new DataTransfer();
  transfer.items.add(new File([rows], 'revenue.csv', { type: 'text/csv' }));
  chooser.dispatchEvent(
    new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
  );
  await expectLineAndUndo(studio);
});

test.each([
  ['text-only data', 'name,place\nAlice,North\nBob,South', 'name', 'Alice'],
  [
    'repeated region and product data',
    'region,product,sales\nNorth,A,10\nNorth,B,20\nSouth,A,30\nSouth,B,40',
    'region',
    'North',
  ],
])('pasting %s stays a table with no notice', async (_name, text, column, first) => {
  const studio = await renderStudio({ hash: '#/new' });
  await pasteNew(studio, text);
  await expectCell(studio, column, 1, first);
  expect((await downloadProject(studio)).chartType).toBe('table');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await expect.element(studio.getByRole('status', { name: 'Notifications' })).toHaveTextContent('');
  expect(studio.getByRole('alert').elements()).toHaveLength(0);
});

test('a JSON chart spec opens as its own type with no extra undo step', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const spec = referencePatterns.find((pattern) => pattern.id === 'composition')?.spec;
  if (!spec) throw new Error('Expected the composition sample.');
  await pasteNew(studio, JSON.stringify(spec));
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  const project = await downloadProject(studio);
  expect(project.chartType).toBe('stacked-area');
  expect(project.spec).toEqual(spec);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('a sample opens as its own type with no extra undo step', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await studio.getByRole('button', { name: 'Parts of the whole', exact: true }).click();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  expect((await downloadProject(studio)).chartType).toBe('stacked-area');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('the editor import Start a new chart opens Chart type with a line', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const dialog = await openImport(studio);
  await dialog.getByRole('textbox', { name: 'Or paste data' }).fill(rows);
  await choose(studio, 'Import action', 'Start a new chart', dialog);
  await dialog.getByRole('button', { name: 'Preview your data' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await studio
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('link', { name: 'Visualize' })
    .click();
  await expect
    .element(studio.getByRole('tab', { name: 'Chart type' }))
    .toHaveAttribute('aria-selected', 'true');
  await expectLineAndUndo(studio);
});
