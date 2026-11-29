import { expect, test } from 'vitest';
import {
  choose,
  downloadProject,
  downloadText,
  goToStep,
  goToTab,
  importData,
  openSection,
  preview,
  type Studio,
  SUMMARY_ROWS,
  select,
  summarize,
} from '../../test/data-step';
import { renderStudio } from '../../test/studio';

const REPLACEMENT = { region: 'area', value: 'amount' };
const REUSABLE_TITLE = 'A reusable comparison';

async function replaceData(studio: Studio) {
  await importData(studio, 'region,value\nA,10\nB,30');
  await goToTab(studio, 'Annotate');
  await studio.getByRole('textbox', { name: 'Title', exact: true }).fill(REUSABLE_TITLE);
  await studio.userEvent.tab();
  await importData(studio, 'area,amount\nC,70\nD,90', REPLACEMENT);
}

test('replacement remaps columns while retaining the table and its title', async () => {
  const studio = await renderStudio();
  await replaceData(studio);
  await expect.element(studio.getByRole('textbox', { name: 'region, row 1' })).toHaveValue('C');
  await expect.element(studio.getByRole('textbox', { name: 'value, row 2' })).toHaveValue('90');
  await goToStep(studio, 'Visualize');
  await expect
    .element(preview(studio).getByRole('grid', { name: `Table: ${REUSABLE_TITLE}` }))
    .toBeVisible();
});

test('Undo restores both columns after replacing data', async () => {
  const studio = await renderStudio();
  await replaceData(studio);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'region, row 1' })).toHaveValue('A');
  await expect.element(studio.getByRole('textbox', { name: 'value, row 1' })).toHaveValue('10');
  await expect.element(studio.getByRole('textbox', { name: 'value, row 2' })).toHaveValue('30');
});

async function openPhoneInspector(studio: Studio) {
  await studio.getByRole('button', { name: /^Editor panel,/ }).click();
}

async function leaveAndReturn(studio: Studio) {
  await goToStep(studio, 'Data');
  await goToStep(studio, 'Visualize');
}

test('the phone inspector keeps unfinished composition choices after visiting Data', async () => {
  const studio = await renderStudio({ viewport: { width: 390, height: 844 } });
  await openPhoneInspector(studio);
  await goToTab(studio, 'Chart type');
  await choose(studio, 'Horizontal field', 'revenue');
  await leaveAndReturn(studio);
  await goToTab(studio, 'Chart type');
  await expect.element(select(studio, 'Horizontal field')).toHaveTextContent('revenue');
});

test('the phone inspector keeps unfinished annotation fields after visiting Data', async () => {
  const studio = await renderStudio({ viewport: { width: 390, height: 844 } });
  await openPhoneInspector(studio);
  await goToTab(studio, 'Annotate');
  await studio.getByRole('textbox', { name: 'Y anchor' }).fill('300');
  await studio.getByRole('textbox', { name: 'Annotation text' }).fill('Unfinished annotation');
  await leaveAndReturn(studio);
  await goToTab(studio, 'Annotate');
  await expect.element(studio.getByRole('textbox', { name: 'Y anchor' })).toHaveValue('300');
  await expect
    .element(studio.getByRole('textbox', { name: 'Annotation text' }))
    .toHaveValue('Unfinished annotation');
});

const TRANSFORM_SOURCE = [
  { region: 'North', value: 10 },
  { region: 'North', value: 30 },
  { region: 'South', value: 50 },
];
const TRANSFORM = [
  { aggregate: [{ field: 'value', op: 'mean', as: 'average' }], groupby: ['region'] },
];

test('suggestions can use an authored transform output and keep the source on reopen', async () => {
  const studio = await renderStudio();
  await importData(
    studio,
    JSON.stringify({
      mark: 'bar',
      data: TRANSFORM_SOURCE,
      transform: TRANSFORM,
      encoding: {
        x: { field: 'region', type: 'nominal' },
        y: { field: 'average', type: 'quantitative' },
      },
    }),
  );
  await goToTab(studio, 'Refine');
  await expect.element(select(studio, 'Y axis')).toHaveTextContent('average');
  await goToTab(studio, 'Chart type');
  await choose(studio, 'Categories', 'region');
  await choose(studio, 'Measure', 'average');
  await studio
    .getByRole('group', { name: 'Suggested for your data' })
    .getByRole('button')
    .first()
    .click();
  const project = await downloadProject(studio);
  expect(project.source).toEqual(TRANSFORM_SOURCE);
  expect(project.spec.transform).toEqual(TRANSFORM);
  expect(project.spec.encoding.x.field).toBe('average');

  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'A clear comparison', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: /^Two countries,.* document menu$/ }))
    .toBeVisible();
  await importData(studio, JSON.stringify(project));
  await goToStep(studio, 'Visualize');
  await expect.element(preview(studio).getByLabelText('North: 20', { exact: true })).toBeVisible();
  const reopened = await downloadProject(studio);
  expect(reopened.source).toEqual(TRANSFORM_SOURCE);
  expect(reopened.spec.transform).toEqual(TRANSFORM);
});

test('removing series grouping requires a data decision and keeps the current grouping', async () => {
  const studio = await renderStudio();
  await openSection(studio, /^Colors\b/);
  await choose(studio, 'Color by', 'One color');
  const panel = studio.getByRole('tabpanel', { name: 'Refine' });
  await expect.element(panel.getByRole('alert')).toMatchTextContent('filter or summarize');
  await expect.element(select(panel, 'Color by')).toHaveTextContent('company');
  expect((await downloadProject(studio)).spec.encoding.color.field).toBe('company');
});

test('a direct title edit updates the chart and can be undone', async () => {
  const studio = await renderStudio();
  const editing = studio.getByRole('switch', { name: 'Edit chart elements' });
  (await editing.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(editing).toBeChecked();
  const title = preview(studio)
    .getByText(/Amazon pulls away/)
    .first();
  await title.click();
  await title.dblClick();
  const editor = preview(studio).getByRole('textbox');
  await expect.element(editor).toHaveFocus();
  await editor.fill('Edited headline');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(preview(studio).getByText('Edited headline', { exact: true }).first())
    .toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(title).toBeVisible();
});

test('Standard motion saves the classic animation setting without a validation alert', async () => {
  const studio = await renderStudio();
  await goToTab(studio, 'Layout');
  await choose(studio, 'Motion', 'Standard · classic timing');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  expect((await downloadProject(studio)).spec.animation).toBe(true);
});

test('hiding endpoint labels keeps their number format without a validation alert', async () => {
  const studio = await renderStudio();
  await goToTab(studio, 'Refine');
  await openSection(studio, /^Labels\b/);
  await choose(studio, 'Endpoint labels', 'Hidden · use legend');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  expect((await downloadProject(studio)).spec.endpointLabels).toEqual({
    format: '$,.0f',
    show: false,
  });
});

test('summarized data can become an annotated chart and export to SVG', async () => {
  const studio = await renderStudio();
  await importData(studio, SUMMARY_ROWS);
  await summarize(studio, 'Mean', 'region', 'value');
  await goToTab(studio, 'Chart type');
  await choose(studio, 'Horizontal field', 'value');
  await choose(studio, 'Vertical field', 'region');
  const bars = studio
    .getByRole('group', { name: 'Bars and columns' })
    .getByRole('button', { name: 'Bars', exact: true });
  await bars.click();
  await expect.element(bars).toHaveAttribute('aria-pressed', 'true');
  await goToTab(studio, 'Annotate');
  await choose(studio, 'Reference axis', 'X · vertical line');
  await studio.getByRole('textbox', { name: 'X anchor' }).fill('20');
  await studio.getByRole('textbox', { name: 'Annotation text' }).fill('Target');
  await studio.getByRole('button', { name: 'Add annotation' }).click();
  await expect.element(preview(studio).getByText('Target', { exact: true }).first()).toBeVisible();

  await goToStep(studio, 'Publish');
  const publishing = studio.getByRole('complementary', { name: 'Publish' });
  await publishing
    .getByRole('radiogroup', { name: 'Export format' })
    .getByText('SVG', { exact: true })
    .click();
  const svg = await downloadText(
    () =>
      publishing
        .getByRole('group', { name: 'Export', exact: true })
        .getByRole('button', { name: 'Export', exact: true })
        .click(),
    'openchart.svg',
  );
  expect(svg).toContain('Target');
  const project = await downloadProject(studio);
  expect(project.source).toHaveLength(4);
  expect(project.spec.data.map((row: { value: number }) => row.value)).toEqual([10, 30]);
});
