/** The custom chart notice and recorded chart type in the rendered editor. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { rates } from '../../../__tests__/fixtures/phase-3-projects';
import { newProject, parseProject } from '../../../core/project';
import { renderStudio } from '../../../test/studio';

const donut: ChartSpec = {
  mark: { type: 'arc', innerRadius: 0.65 },
  data: [
    { region: 'North', value: 10 },
    { region: 'South', value: 20 },
  ],
  encoding: {
    theta: { field: 'value', type: 'quantitative' },
    color: { field: 'region', type: 'nominal' },
  },
};
const noticeText =
  'This chart was made outside the chart types here. It draws as it is, and the Annotate and Layout settings work. Choose a type to get its settings.';

test('an imported donut has no pressed type and shows the notice until a type is chosen', async () => {
  const project = parseProject(JSON.stringify(donut));
  const studio = await renderStudio({ hash: '#/visualize/chart-type', project });

  const panel = studio.getByRole('tabpanel');
  const notice = panel.getByText('Custom chart', { exact: true });
  const explanation = panel.getByText(noticeText, { exact: true });
  const gallery = panel.getByRole('group', {
    name: /^(Bars and columns|Lines and areas|Distribution|Correlation|Tables and maps)$/,
  });
  await expect.element(gallery).toHaveLength(5);
  await expect.element(gallery.getByRole('button', { pressed: true })).not.toBeInTheDocument();
  await expect.element(notice).toBeVisible();
  await expect.element(explanation).toBeVisible();

  const table = gallery.getByRole('button', { name: 'Table', exact: true });
  await table.click();
  await expect.element(table).toHaveAttribute('aria-pressed', 'true');
  await expect.element(notice).not.toBeInTheDocument();
  await expect.element(explanation).not.toBeInTheDocument();
});

test('Refine shows the custom chart notice in place of chart settings', async () => {
  const project = parseProject(JSON.stringify(donut));
  const studio = await renderStudio({ hash: '#/visualize/refine', project });
  const panel = studio.getByRole('tabpanel');
  await expect.element(panel.getByText('Custom chart', { exact: true })).toBeVisible();
  await expect.element(panel.getByText(noticeText, { exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Colors', exact: true }))
    .not.toBeInTheDocument();
});

test('the recorded type controls the gallery when it differs from the spec', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/chart-type',
    project: { ...newProject(rates), chartType: 'custom' },
  });
  const panel = studio.getByRole('tabpanel');
  const notice = panel.getByText('Custom chart', { exact: true });
  const lines = panel.getByRole('button', { name: 'Lines', exact: true });
  await expect.element(lines).toHaveAttribute('aria-pressed', 'false');
  await expect.element(notice).toBeVisible();

  await lines.click();
  await expect.element(lines).toHaveAttribute('aria-pressed', 'true');
  await expect.element(notice).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(lines).toHaveAttribute('aria-pressed', 'false');
  await expect.element(notice).toBeVisible();
});
