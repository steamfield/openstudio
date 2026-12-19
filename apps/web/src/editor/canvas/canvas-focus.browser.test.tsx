/** Pointer selection hands editing to the Inspector without taking keyboard selection away. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { addTypedNote, annotationRow } from '../../test/annotate-step';
import { goToTab } from '../../test/data-step';
import { annotatedProject } from '../../test/fixtures/annotate-projects';
import { renderStudio } from '../../test/studio';
import { chooseSample, preview, type Studio, sectionHead } from '../../test/visualize-step';

test('a title click opens Text and typing replaces the selected title in one undo step', async () => {
  // One chain: the typing replaces the title only because the click selected it, and Undo
  // checks that the typed text was one step.
  const studio = await renderStudio();
  const title = 'Amazon pulls away from its peers';
  await preview(studio).getByText(title, { exact: true }).click();
  const field = studio.getByRole('textbox', { name: 'Title', exact: true });
  await expect.element(field).toHaveFocus();
  await expect.element(sectionHead(studio, 'Text')).toHaveAttribute('aria-expanded', 'true');
  await studio.userEvent.keyboard('Replacement title{Tab}');
  await expect.element(field).toHaveValue('Replacement title');
  await expect
    .element(preview(studio).getByText('Replacement title', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Set the title to “Replacement title”');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(field).toHaveValue(title);
  await expect.element(preview(studio).getByText(title, { exact: true })).toBeVisible();
});

async function selectedText(studio: Studio, label: string, value: string) {
  const scope =
    label === 'Text' || label === 'Label'
      ? studio.getByRole('group', { name: 'Selected note', exact: true })
      : studio;
  const field = scope.getByRole('textbox', { name: label, exact: true });
  await expect.element(field).toHaveFocus();
  await expect.element(field).toHaveValue(value);
  await expect
    .poll(() => {
      const input = field.element();
      if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement))
        throw new Error(`Expected ${label} to be a text input.`);
      return [input.selectionStart, input.selectionEnd];
    })
    .toEqual([0, value.length]);
}

const title = 'Amazon pulls away from its peers';

test.each([
  ['Description', 'Annual revenue, 2019–2024 · $ billions'],
  ['Notes', 'Rounded example data; fiscal-year reporting periods differ.'],
  ['Source name', 'Source: Company annual reports (SEC 10-K filings)'],
  ['Byline', 'Graphics desk'],
])('a %s click reopens Text and selects its value', async (label, value) => {
  const studio = await renderStudio();
  await goToTab(studio, 'Annotate');
  if (label === 'Byline') {
    await studio.getByRole('textbox', { name: label, exact: true }).fill(value);
    await studio.userEvent.tab();
  }
  await sectionHead(studio, /^Text/).click();
  await preview(studio).getByText(value, { exact: true }).click();
  await selectedText(studio, label, value);
  await expect.element(sectionHead(studio, 'Text')).toHaveAttribute('aria-expanded', 'true');
});

test('a text note click opens Annotations and selects Text', async () => {
  const studio = await renderStudio({ project: annotatedProject() });
  await preview(studio).getByText('Peak', { exact: true }).click();
  await selectedText(studio, 'Text', 'Peak');
  await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'true');
  await sectionHead(studio, /^Annotations/).click();
  await preview(studio).getByText('Later', { exact: true }).click();
  await selectedText(studio, 'Text', 'Later');
  await expect.element(sectionHead(studio, 'Annotations')).toHaveAttribute('aria-expanded', 'true');
});

test.each(['Range', 'Line'] as const)(
  'a %s note click reopens Annotations and selects Label',
  async (kind) => {
    const studio = await renderStudio({
      hash: '#/visualize/annotate',
      project: annotatedProject(),
    });
    const label = `${kind} label`;
    await addTypedNote(studio, {
      kind,
      anchors: kind === 'Range' ? ['2020', '2021'] : ['250'],
      text: label,
    });
    await sectionHead(studio, /^Annotations/).click();
    await goToTab(studio, 'Refine');
    await preview(studio).getByText(label, { exact: true }).click();
    await selectedText(studio, 'Label', label);
    await expect
      .element(sectionHead(studio, 'Annotations'))
      .toHaveAttribute('aria-expanded', 'true');
  },
);

test.each([
  ['X', 'Horizontal axis', '2020', ''],
  ['Y', 'Vertical axis', 'Revenue · $ billions', 'Revenue · $ billions'],
])(
  'an %s axis click from Layout reveals and selects its title',
  async (axis, section, label, value) => {
    const studio = await renderStudio();
    await sectionHead(studio, new RegExp(`^${section}`)).click();
    await goToTab(studio, 'Layout');
    await preview(studio).getByText(label, { exact: true }).first().click();
    await selectedText(studio, `${axis} axis title`, value);
    await expect
      .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
      .toHaveAttribute('aria-selected', 'true');
    await expect.element(sectionHead(studio, section)).toHaveAttribute('aria-expanded', 'true');
  },
);

test('a named series click focuses its color without selecting the hex text', async () => {
  const studio = await renderStudio();
  await sectionHead(studio, /^Colors/).click();
  await preview(studio)
    .getByRole('list', { name: 'Endpoint labels', exact: true })
    .getByText('Amazon', { exact: true })
    .click();
  const field = studio.getByRole('textbox', { name: 'Amazon color', exact: true });
  await expect.element(field).toHaveFocus();
  await expect.element(sectionHead(studio, 'Colors')).toHaveAttribute('aria-expanded', 'true');
  const input = field.element();
  if (!(input instanceof HTMLInputElement)) throw new Error('Expected a color input.');
  expect(input.selectionStart).toBe(input.selectionEnd);
});

test('a legend entry click focuses its named color row', async () => {
  const studio = await renderStudio();
  await studio
    .getByRole('radiogroup', { name: 'Legend shown', exact: true })
    .getByText('Shown', { exact: true })
    .click();
  await preview(studio)
    .getByRole('group', { name: 'Chart legend', exact: true })
    .getByText('Amazon', { exact: true })
    .click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Amazon color', exact: true }))
    .toHaveFocus();
});

test('a legend click reveals Legend and focuses the checked position', async () => {
  // Imported scatter plots can use a continuous legend, whose bar selects the whole legend.
  const studio = await renderStudio({
    project: newProject({
      mark: 'point',
      data: dataTable([
        { value: 1, rate: 2 },
        { value: 3, rate: 4 },
      ]).rows,
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'rate', type: 'quantitative' },
        color: { field: 'value', type: 'quantitative' },
      },
      legend: { show: true },
    }),
  });
  await sectionHead(studio, /^Legend/).click();
  await preview(studio)
    .getByRole('img', { name: /^Color scale/ })
    .click({ position: { x: 10, y: 4 } });
  await expect.element(sectionHead(studio, 'Legend')).toHaveAttribute('aria-expanded', 'true');
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Legend position', exact: true })
        .getByRole('radio', { name: 'Automatic', exact: true }),
    )
    .toHaveFocus();
});

test('a table header click focuses and selects Column heading', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'The details matter');
  await goToTab(studio, 'Annotate');
  await preview(studio).getByRole('button', { name: 'Price', exact: true }).click();
  await selectedText(studio, 'Column heading', 'Price');
});

test('a second note click keeps focus on the chart for arrow nudging', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate', project: annotatedProject() });
  const note = preview(studio).getByText('Peak', { exact: true });
  await note.click();
  await selectedText(studio, 'Text', 'Peak');
  await note.click();
  await expect.element(preview(studio).getByRole('group').first()).toHaveFocus();
  await studio.userEvent.keyboard('{ArrowRight}');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Move the note “Peak”');
});

test('Shift Tab selection keeps focus on the chart and Enter opens its inline editor', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate', project: annotatedProject() });
  await annotationRow(studio, 'Peak').click();
  const chart = preview(studio).getByRole('group').first();
  chart.element().focus();
  await studio.userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  await expect.element(chart).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(preview(studio).getByRole('textbox')).toHaveFocus();
  await expect
    .element(preview(studio).getByRole('textbox'))
    .toHaveValue('Rounded example data; fiscal-year reporting periods differ.');
});

test('a note list press keeps focus in the list', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate', project: annotatedProject() });
  const row = annotationRow(studio, 'Later');
  await row.click();
  await expect.element(row).toHaveAttribute('aria-selected', 'true');
  await expect.element(row).toHaveFocus();
});

test('a title double click keeps the inline editor focused', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await preview(studio).getByText(title, { exact: true }).dblClick();
  const inline = preview(studio).getByRole('textbox');
  await expect.element(inline).toHaveFocus();
  await expect.element(inline).toHaveValue(title);
  await studio.userEvent.keyboard('Inline title{Enter}');
  await expect.element(preview(studio).getByText('Inline title', { exact: true })).toBeVisible();
});

test('an axis click with a placement tool armed stays on Annotate', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await studio
    .getByRole('group', { name: 'Add a note', exact: true })
    .getByRole('button', { name: 'Range', exact: true })
    .click();
  await preview(studio).getByText('Revenue · $ billions', { exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(preview(studio).getByRole('group').first()).toHaveFocus();
  await preview(studio).getByText(title, { exact: true }).click();
  await selectedText(studio, 'Title', title);
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Add a note', exact: true })
        .getByRole('button', { name: 'Range', exact: true }),
    )
    .toHaveAttribute('aria-pressed', 'true');
  await studio
    .getByRole('group', { name: 'Add a note', exact: true })
    .getByRole('button', { name: 'Range', exact: true })
    .click();
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Add a note', exact: true })
        .getByRole('button', { name: 'Range', exact: true }),
    )
    .toHaveAttribute('aria-pressed', 'false');
  const source = 'Source: Company annual reports (SEC 10-K filings)';
  await preview(studio).getByText(source, { exact: true }).click();
  await selectedText(studio, 'Source name', source);
});

test('a series without a color row keeps focus on the chart', async () => {
  // This many named series would be impractical to author through the data grid.
  const studio = await renderStudio({
    project: newProject({
      ...structuredClone(revenueSpec),
      data: Array.from({ length: 21 }, (_, index) => [
        {
          id: `${index}-2023`,
          year: '2023-01-01',
          revenue: 100 + index,
          company: `Series ${index + 1}`,
        },
        {
          id: `${index}-2024`,
          year: '2024-01-01',
          revenue: 150 + index,
          company: `Series ${index + 1}`,
        },
      ]).flat(),
      legend: { show: true },
      endpointLabels: false,
    }),
  });
  await preview(studio)
    .getByRole('group', { name: 'Chart legend', exact: true })
    .getByText('Series 1', { exact: true })
    .click();
  await expect.element(sectionHead(studio, 'Colors')).toHaveAttribute('aria-expanded', 'true');
  await expect
    .element(studio.getByRole('textbox', { name: 'Series 1 color', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(preview(studio).getByRole('group').first()).toHaveFocus();
});
