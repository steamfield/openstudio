/** Custom charts and the recognized arc shapes beside them. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { parseProject } from '@openstudio/core/project';
import { expect, test } from 'vitest';
import { goToTab, importData } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { preview } from '../../../test/visualize-step';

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
const custom: ChartSpec = {
  ...donut,
  mark: { type: 'arc', innerRadius: 0.65, startAngle: -Math.PI / 2, endAngle: 0 },
};
const noticeText =
  'This chart was made outside the chart types here. It draws as it is, and the Annotate and Layout settings work. Choose a type to get its settings.';

test('a custom chart shows the Custom chart notice until a gallery type is chosen; Undo restores it', async () => {
  const project = parseProject(JSON.stringify(custom));
  const studio = await renderStudio({ hash: '#/visualize/chart-type', project });
  const panel = studio.getByRole('tabpanel');
  const notice = panel.getByText('Custom chart', { exact: true });
  const explanation = panel.getByText(noticeText, { exact: true });
  const gallery = panel.getByRole('grid', { name: /^(?!Suggested for your data$).+/ });
  await expect.element(gallery).toHaveLength(7);
  await expect.element(gallery.getByRole('row', { selected: true })).not.toBeInTheDocument();
  await expect.element(notice).toBeVisible();
  await expect.element(explanation).toBeVisible();
  await expect
    .element(preview(studio).getByRole('img', { name: /^(Pie|Donut) chart/ }))
    .toBeVisible();
  const table = gallery.getByRole('row', { name: 'Table', exact: true });
  await table.click();
  await expect.element(table).toHaveAttribute('aria-selected', 'true');
  await expect.element(notice).not.toBeInTheDocument();
  await expect.element(explanation).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(notice).toBeVisible();
  await expect.element(explanation).toBeVisible();
  await expect.element(gallery.getByRole('row', { selected: true })).not.toBeInTheDocument();
});

test('Refine shows the custom chart notice in place of chart settings', async () => {
  const project = parseProject(JSON.stringify(custom));
  const studio = await renderStudio({ hash: '#/visualize/refine', project });
  const panel = studio.getByRole('tabpanel');
  await expect.element(panel.getByText('Custom chart', { exact: true })).toBeVisible();
  await expect.element(panel.getByText(noticeText, { exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Colors', exact: true }))
    .not.toBeInTheDocument();
});

for (const [name, mark] of [
  ['Pie', { type: 'arc' }],
  ['Donut', { type: 'arc', innerRadius: 0.65 }],
] as const) {
  test(`an imported ${name} is recognized instead of showing the Custom chart notice`, async () => {
    const studio = await renderStudio();
    await importData(studio, JSON.stringify({ ...donut, mark }));
    await goToTab(studio, 'Chart type');
    const panel = studio.getByRole('tabpanel');
    await expect
      .element(
        panel
          .getByRole('grid', { name: 'Parts of a whole', exact: true })
          .getByRole('row', { name, exact: true }),
      )
      .toHaveAttribute('aria-selected', 'true');
    await expect.element(panel.getByText('Custom chart', { exact: true })).not.toBeInTheDocument();
    await expect.element(panel.getByText(noticeText, { exact: true })).not.toBeInTheDocument();
  });
}
