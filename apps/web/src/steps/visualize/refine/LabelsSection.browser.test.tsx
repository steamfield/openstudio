/** Value labels expose placement, affixes or arc formats according to the chart type. */

import { applyOperation } from '@openstudio/core/operations/apply';
import { MAX_PROJECT_BYTES, serializeProject } from '@openstudio/core/project';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject, singleLineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { describe, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { publishedCopies } from '../../../editor/commands/published-copies.test-support';
import { mountPublishedChart } from '../../../test/published-chart';
import { expectUndo, pressChoice, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview, sectionHead, select } from '../../../test/visualize-step';

function projectNearSizeLimit() {
  const project = authored(
    'bar',
    (chart) => {
      chart.labels = { prefix: '$', suffix: 'bn' };
    },
    'company,revenue,memo\nAcme,20,\nBeta,30,\nCore,40,',
  );
  // A large unused source column leaves room for the saved affixes but not the new one.
  const remaining = MAX_PROJECT_BYTES - new Blob([serializeProject(project)]).size;
  const memo = 'x'.repeat(Math.floor((remaining - 128) / 2));
  project.source[0].memo = memo;
  project.spec.data[0].memo = memo;
  return project;
}

test('Show values off and on', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await expect.element(sectionHead(studio, 'Labels Values')).toBeVisible();
  const toggle = studio.getByRole('switch', { name: 'Show values', exact: true });
  await expect.element(toggle).toBeChecked();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Label placement', exact: true }))
    .toBeVisible();
  for (const name of ['Prefix', 'Suffix'])
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toBeVisible();
  await studio.getByText('Show values', { exact: true }).click();
  expect((await readChartDocument(studio)).labels).toEqual({ density: 'none', format: '.3~s' });
  await expectUndo(studio, 'Hide data labels');
  await expect.element(sectionHead(studio, 'Labels Off')).toBeVisible();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Label placement', exact: true }))
    .not.toBeInTheDocument();
  for (const name of ['Prefix', 'Suffix'])
    await expect
      .element(studio.getByRole('textbox', { name, exact: true }))
      .not.toBeInTheDocument();
  await studio.getByText('Show values', { exact: true }).click();
  expect((await readChartDocument(studio)).labels).toEqual({ density: 'all', format: '.3~s' });
  await expectUndo(studio, 'Show all data labels');
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Label placement', exact: true }))
    .toBeVisible();
  for (const name of ['Prefix', 'Suffix'])
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toBeVisible();
});
test('Placement writes adaptive, inside or outside', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const group = studio.getByRole('radiogroup', { name: 'Label placement', exact: true });
  await expect.element(group.getByRole('radio', { name: 'Automatic', exact: true })).toBeChecked();
  for (const [option, placement, label] of [
    ['Inside', 'inside', 'Place labels inside the bars'],
    ['Outside', 'outside', 'Place labels outside the bars'],
    ['Automatic', 'adaptive', 'Place labels automatically'],
  ]) {
    await pressChoice(studio, 'Label placement', option);
    expect((await readChartDocument(studio)).labels).toEqual({
      density: 'all',
      format: '.3~s',
      placement,
    });
    await expectUndo(studio, label);
  }
});
test('Around values updates the live example', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const help = (example: string) =>
    studio.getByText(
      `Prefix and suffix. Labels read ${example}. Automatic puts a label inside each part tall enough to hold it.`,
      { exact: true },
    );
  await expect.element(help('1.46B')).toBeVisible();
  await expect.element(preview(studio).getByText('1.46B', { exact: true })).toBeVisible();
  await studio.getByRole('textbox', { name: 'Prefix', exact: true }).fill('$');
  await studio.userEvent.tab();
  expect((await readChartDocument(studio)).labels).toEqual({
    density: 'all',
    format: '.3~s',
    prefix: '$',
  });
  await expectUndo(studio, 'Set label prefix to “$”');
  await expect.element(help('$1.46B')).toBeVisible();
  await expect.element(preview(studio).getByText('$1.46B', { exact: true })).toBeVisible();
  await studio.getByRole('textbox', { name: 'Suffix', exact: true }).fill('!');
  await studio.userEvent.tab();
  expect((await readChartDocument(studio)).labels).toEqual({
    density: 'all',
    format: '.3~s',
    prefix: '$',
    suffix: '!',
  });
  await expect.element(help('$1.46B!')).toBeVisible();
  await expect.element(preview(studio).getByText('$1.46B!', { exact: true })).toBeVisible();
  await expectUndo(studio, 'Set label suffix to “!”');
});
test('Donut labels offer values, format, prefix and suffix, without placement', async () => {
  const studio = await renderStudio({ project: refineProject('donut') });
  await expect
    .element(studio.getByRole('switch', { name: 'Show values', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Automatic Label format', exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio.getByText('A donut has no axes and no sorting: slices are ordered by value.', {
        exact: true,
      }),
    )
    .toBeVisible();
  const labels = studio.getByRole('group', { name: /^Labels\b/ });
  await expect
    .element(labels.getByRole('radiogroup', { name: 'Label placement', exact: true }))
    .not.toBeInTheDocument();
  for (const name of ['Prefix', 'Suffix'])
    await expect.element(labels.getByRole('textbox', { name, exact: true })).toBeVisible();
});
test('a donut label prefix draws before every slice value and is one undo step', async () => {
  const studio = await renderStudio({ project: refineProject('donut') });
  const labels = studio.getByRole('group', { name: /^Labels\b/ });
  await labels.getByRole('textbox', { name: 'Prefix', exact: true }).fill('$');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(
      labels.getByText(
        'Automatic shows shares. Choose a number format before adding a prefix or suffix.',
      ),
    )
    .toBeVisible();
  await expect.element(preview(studio).getByText('Core 44.4%', { exact: true })).toBeVisible();
  await select(studio, /Label format$/, 'Whole numbers');
  await labels.getByRole('textbox', { name: 'Prefix', exact: true }).fill('$');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set label prefix to “$”');
  for (const text of ['Core $40', 'Beta $30', 'Acme $20'])
    await expect.element(preview(studio).getByText(text, { exact: true })).toBeVisible();
  await select(studio, /Label format$/, 'Automatic');
  await expect
    .element(studio.getByText('Clear the prefix and suffix before switching to Automatic.'))
    .toBeVisible();
  await labels.getByRole('textbox', { name: 'Prefix', exact: true }).fill('');
  await studio.userEvent.keyboard('{Enter}');
  await select(studio, /Label format$/, 'Automatic');
  await expect.element(preview(studio).getByText('Core 44.4%', { exact: true })).toBeVisible();
});
test('a donut label offers the share or a formatted amount', async () => {
  const studio = await renderStudio({ project: refineProject('donut') });
  await studio.getByRole('button', { name: /Label format$/ }).click();
  const list = studio.getByRole('listbox');
  await expect.element(list).toBeVisible();
  await expect.element(list.getByRole('option', { name: /^Percent/ })).toHaveLength(0);
  await list.getByRole('option', { name: 'Two decimals', exact: true }).click();
  await expect.element(preview(studio).getByText('Core 40.00', { exact: true })).toBeVisible();
  await expectUndo(studio, 'Set label format to “,.2f”');
});
test('Lines keep Endpoint labels', async () => {
  const studio = await renderStudio();
  await expect.element(sectionHead(studio, 'Labels Names at line ends')).toBeVisible();
  await expect.element(studio.getByRole('button', { name: /Endpoint labels$/ })).toBeVisible();
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Labels Names at line ends', exact: true })
        .getByRole('switch', { name: 'Show values', exact: true }),
    )
    .not.toBeInTheDocument();
});

/** Refused affixes can be retried by restoring their saved text. */
describe('refused affixes retried by restoring the saved text', () => {
  test.each(['Prefix', 'Suffix'])(
    'restoring the saved %s clears a refused affix',
    async (label) => {
      const studio = await renderStudio({ project: projectNearSizeLimit() });
      const labels = studio.getByRole('group', { name: /^Labels/ });
      const field = labels.getByRole('textbox', { name: label, exact: true });
      const saved = label === 'Prefix' ? '$' : 'bn';
      await expect.element(field).toHaveValue(saved);
      await field.fill('x'.repeat(256));
      await studio.userEvent.keyboard('{Enter}');
      const alert = labels.getByRole('alert');
      await expect
        .element(alert)
        .toHaveTextContent('This project exceeds 20 MB. Reduce the source data before saving.');
      await expect.element(field).toHaveAttribute('aria-invalid', 'true');
      await expect
        .element(studio.getByRole('button', { name: 'Undo', exact: true }))
        .toBeDisabled();
      await field.fill(saved);
      await studio.userEvent.keyboard('{Enter}');
      await expect.element(alert).not.toBeInTheDocument();
      await expect.element(field).toHaveValue(saved);
      await expect.element(field).not.toHaveAttribute('aria-invalid', 'true');
      await expect
        .element(
          labels.getByRole('textbox', {
            name: label === 'Prefix' ? 'Suffix' : 'Prefix',
            exact: true,
          }),
        )
        .toHaveValue(label === 'Prefix' ? 'bn' : '$');
    },
  );

  test.each(['Prefix', 'Suffix'])(
    'an unchanged sibling cannot dismiss a refused %s',
    async (label) => {
      const studio = await renderStudio({ project: projectNearSizeLimit() });
      const labels = studio.getByRole('group', { name: /^Labels/ });
      const field = labels.getByRole('textbox', { name: label, exact: true });
      const sibling = labels.getByRole('textbox', {
        name: label === 'Prefix' ? 'Suffix' : 'Prefix',
        exact: true,
      });
      const rejected = 'x'.repeat(256);
      await field.fill(rejected);
      await studio.userEvent.keyboard('{Enter}');
      const alert = labels.getByRole('alert');
      await expect
        .element(alert)
        .toHaveTextContent('This project exceeds 20 MB. Reduce the source data before saving.');
      await sibling.click();
      await studio.userEvent.tab();
      await expect
        .element(alert)
        .toHaveTextContent('This project exceeds 20 MB. Reduce the source data before saving.');
      await expect.element(field).toHaveValue(rejected);
      await expect.element(sibling).toHaveValue(label === 'Prefix' ? 'bn' : '$');
      await expect
        .element(studio.getByRole('button', { name: 'Undo', exact: true }))
        .toBeDisabled();
      await field.fill(label === 'Prefix' ? '$' : 'bn');
      await studio.userEvent.keyboard('{Enter}');
      await expect.element(alert).not.toBeInTheDocument();
    },
  );
});

/** Label examples, keyboard commits and ungrouped area guidance. */
describe('label examples, keyboard commits and ungrouped area guidance', () => {
  test('A donut summary uses its value channel and clears with Automatic', async () => {
    const studio = await renderStudio({ project: refineProject('donut') });
    const before = await readChartDocument(studio);
    await studio.getByRole('button', { name: /Label format$/ }).click();
    await expect
      .element(studio.getByRole('listbox').getByRole('option', { name: /^Percent/ }))
      .toHaveLength(0);
    await studio.getByRole('option', { name: 'Two decimals', exact: true }).click();
    await expect.element(sectionHead(studio, 'Labels Values, 20.00')).toBeVisible();
    await expect.element(preview(studio).getByText('Acme 20.00', { exact: true })).toBeVisible();
    await select(studio, /Label format$/, 'Automatic');
    expect((await readChartDocument(studio)).labels).toEqual(before.labels);
    await expect.element(sectionHead(studio, 'Labels Values')).toBeVisible();
    await expectUndo(studio, 'Clear the label format');
    await expect.element(preview(studio).getByText('Acme 22.2%', { exact: true })).toBeVisible();
  });

  test('Enter commits an affix once and Undo restores its field and example', async () => {
    const studio = await renderStudio();
    await chooseSample(studio, 'A clear comparison');
    const before = await readChartDocument(studio);
    const prefix = studio.getByRole('textbox', { name: 'Prefix', exact: true });
    await prefix.fill('$');
    await studio.userEvent.keyboard('{Enter}');
    await expectUndo(studio, 'Set label prefix to “$”');
    await expect.element(preview(studio).getByText('$1.46B', { exact: true })).toBeVisible();
    await studio.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(await readChartDocument(studio)).toEqual(before);
    await expect.element(prefix).toHaveValue('');
    await expect.element(preview(studio).getByText('1.46B', { exact: true })).toBeVisible();
    await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  });

  test('An area without Group by explains its disabled stack choices', async () => {
    const built = applyOperation(
      singleLineProject(),
      {
        name: 'chartType.choose',
        input: { type: 'area', assignment: { labels: ['year'], values: ['revenue'] } },
      },
      { now: () => 0, newId: () => 'area-id' },
    );
    if (!built.ok) throw new Error(built.message);
    const studio = await renderStudio({ project: built.project });
    const group = studio.getByRole('radiogroup', { name: 'Stack mode', exact: true });
    await expect
      .element(group)
      .toHaveAccessibleDescription('Choose a Group by column in Chart type first.');
    for (const name of ['Overlapping', 'Stacked', 'Percent'])
      await expect.element(group.getByRole('radio', { name, exact: true })).toBeDisabled();
  });

  test('Percent label examples match the first part of its category total', async () => {
    const project = refineProject(
      'stacked-bar',
      'year,company,revenue,region\n2023-01-01,Acme,23,North\n2023-01-01,Beta,27,South\n2024-01-01,Acme,25,North\n2024-01-01,Beta,35,South',
    );
    const studio = await renderStudio({ project });
    await pressChoice(studio, 'Stack mode', 'Percent');
    await expect
      .element(
        studio.getByText(
          'Labels read 46%. Automatic puts a label inside each part tall enough to hold it.',
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect.element(preview(studio).getByText('46%', { exact: true })).toBeVisible();
  });

  test('Label examples inherit the value channel format', async () => {
    const project = authored(
      'bar',
      (chart) => {
        if (chart.encoding.x) chart.encoding.x.format = '$,.0f';
      },
      'company,region,revenue,profit\nAcme,North,23,5\nBeta,South,30,8\nCore,North,40,12',
    );
    const studio = await renderStudio({ project });
    await expect
      .element(
        studio.getByText(
          'Prefix and suffix. Labels read $23. Automatic puts a label inside each part tall enough to hold it.',
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect.element(preview(studio).getByText('$23', { exact: true })).toBeVisible();
  });

  test('Label examples use automatic formatting when neither format is authored', async () => {
    const project = refineProject(
      'bar',
      'company,region,revenue,profit\nAcme,North,1234567,5\nBeta,South,2345678,8\nCore,North,3456789,12',
    );
    const studio = await renderStudio({ project });
    await expect
      .element(
        studio.getByText(
          'Prefix and suffix. Labels read 1.2M. Automatic puts a label inside each part tall enough to hold it.',
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect.element(preview(studio).getByText('1.2M', { exact: true })).toBeVisible();
  });
});

test('Percent hides currency on shares and restores it on returning to Stacked after reopening', async () => {
  const project = refineProject(
    'stacked-bar',
    'year,company,revenue,region\n2023-01-01,Acme,23,North\n2023-01-01,Beta,27,South\n2024-01-01,Acme,25,North\n2024-01-01,Beta,35,South',
  );
  project.spec.chrome = { title: 'Sales by year' };
  const studio = await renderStudio({ project });
  await studio.getByRole('textbox', { name: 'Prefix', exact: true }).fill('$');
  await studio.userEvent.keyboard('{Enter}');
  await studio.getByRole('textbox', { name: 'Axis prefix', exact: true }).fill('$');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set the horizontal axis prefix to “$”');
  const chart = preview(studio);
  await expect.element(chart.getByText('$23', { exact: true })).toBeVisible();
  const before = await readChartDocument(studio);
  await pressChoice(studio, 'Stack mode', 'Percent');
  await expectUndo(studio, 'Show bars as share of total');
  await expect
    .poll(() =>
      chart
        .getByText(/%$/)
        .elements()
        .map((el) => el.textContent)
        .sort(),
    )
    .toEqual(['0%', '100%', '20%', '40%', '42%', '46%', '54%', '58%', '60%', '80%']);
  const published = mountPublishedChart(await readChartDocument(studio));
  await published
    .getByLabelText('2023-01-01, Acme: 23', { exact: true })
    .hover({ position: { x: 12, y: 12 } });
  await expect
    .element(published.getByRole('tooltip'))
    .toMatchTextContent(/^Acmeyear2023revenue23$/);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'Sales by year', exact: true }).click();
  await pressChoice(studio, 'Stack mode', 'Stacked');
  await expectUndo(studio, 'Stack the bars');
  await expect.element(chart.getByText('$23', { exact: true })).toBeVisible();
  expect(await readChartDocument(studio)).toEqual(before);
});

test('line end values follow the axis unit unless the author gives them their own', async () => {
  const studio = await renderStudio({
    project: authored('line', (chart) => {
      chart.endpointLabels = { show: true };
    }),
  });
  const field = studio.getByRole('textbox', { name: 'Axis prefix', exact: true });
  await field.fill('$');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set the vertical axis prefix to “$”');
  const ends = preview(studio);
  await expect.element(ends.getByText('$25', { exact: true })).toBeVisible();
  const endpoint = studio.getByRole('textbox', { name: 'Endpoint prefix' });
  await endpoint.fill('US$');
  await studio.userEvent.keyboard('{Enter}');
  await field.fill('CAD ');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(ends.getByText('US$25', { exact: true })).toBeVisible();
});

test('both Around values hints fit the line end fields', async () => {
  const studio = await renderStudio();
  for (const name of ['Endpoint prefix', 'Endpoint suffix']) {
    const input = (await studio.getByRole('textbox', { name }).findElement()) as HTMLInputElement;
    await document.fonts.ready;
    const css = getComputedStyle(input);
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = css.font;
    expect(context.measureText(input.placeholder).width).toBeLessThanOrEqual(
      input.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight),
    );
  }
});

test('automatic labels and tooltips share decimals in the editor, SVG and embed', async () => {
  const project = authored(
    'bar',
    (chart) => {
      chart.animation = false;
      chart.labels = { density: 'all' };
      if (chart.encoding.x) chart.encoding.x.axis = false;
    },
    'company,revenue\nAcme,12.5\nBeta,15',
  );
  const studio = await renderStudio({ project });
  const paper = await preview(studio).findElement();
  const { image, host } = await publishedCopies(project);
  for (const root of [paper, image, host]) {
    await expect
      .poll(() =>
        Array.from(root.getElementsByTagName('text'), (text) => text.textContent).filter((text) =>
          /^(12\.5|15)/.test(text),
        ),
      )
      .toEqual(['12.5', '15.0']);
  }
  for (const chart of [preview(studio), page.elementLocator(host)]) {
    for (const [company, value] of [
      ['Acme', '12.5'],
      ['Beta', '15.0'],
    ]) {
      await chart.getByLabelText(new RegExp(`^${company}:`)).hover();
      await expect
        .element(chart.getByRole('tooltip'))
        .toHaveAccessibleName(`${company} revenue ${value}`);
    }
  }
});
