/** Source links and accessible descriptions are edited in the Text section. */

import { generateAltText } from '@opendata-ai/openchart-core';
import { embedDocument } from '@openstudio/core/embed-document';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { importedFromResult } from '@openstudio/core/opendata/columnar';
import { openDataImportCall } from '@openstudio/core/opendata/import-call';
import { applied } from '@openstudio/core/operations/social-layout.test-support';
import { newProject } from '@openstudio/core/project';
import { chartOf } from '@openstudio/core/spec-kind';
import { ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { describe, expect, test } from 'vitest';
import { App } from '../../../app/App';
import { paste } from '../../../test/clipboard';
import { findDataKeys } from '../../../test/find-data';
import { modelText, modelTools, stubCustomModel } from '../../../test/network/models';
import { savedProject } from '../../../test/opened-chart-id';
import { expectUndo, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { goToStep, preview, readDocument, type Studio } from '../../../test/visualize-step';

test('Source link follows Source name with help and renders as a link on Publish', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await expect
    .element(studio.getByRole('textbox', { name: 'Alt text', exact: true }))
    .toBeVisible();
  const source = studio.getByRole('textbox', { name: 'Source name', exact: true });
  const link = studio.getByRole('textbox', { name: 'Source link', exact: true });
  await expect.element(link).toBeVisible();
  const sourceElement = await source.findElement();
  const linkElement = await link.findElement();
  expect(
    sourceElement.compareDocumentPosition(linkElement) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await expect
    .element(link)
    .toHaveAccessibleDescription('Readers can follow the source name to this page.');
  await source.fill('BLS');
  await link.fill('https://ex.org/a');
  await studio.userEvent.tab();
  await goToStep(studio, 'Publish');
  await expect
    .element(preview(studio).getByRole('link', { name: /BLS/ }))
    .toHaveAttribute('href', 'https://ex.org/a');
});
test('a source protocol refusal is inline and keeps the document', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await expect
    .element(studio.getByRole('textbox', { name: 'Alt text', exact: true }))
    .toBeVisible();
  const before = await readDocument(studio);
  await expect
    .element(studio.getByRole('textbox', { name: 'Source link', exact: true }))
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Source link', exact: true }).fill('ftp://x');
  await studio.userEvent.tab();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Enter a link that starts with http:// or https://.');
  expect(await readDocument(studio)).toEqual(before);
});
test('table alt text has no generated placeholder and does not add chart advice to Publish', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: newProject(ratesTable),
  });
  await expect
    .element(studio.getByRole('textbox', { name: 'Alt text', exact: true }))
    .toBeVisible();
  const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  await expect.element(alt).not.toHaveAttribute('placeholder');
  await expect
    .element(alt)
    .toHaveAccessibleDescription('Screen readers read this before the table.');
  await alt.fill('Rates by year');
  await studio.userEvent.tab();
  expect(await readDocument(studio)).toMatchObject({ a11y: { description: 'Rates by year' } });
  await goToStep(studio, 'Publish');
  await expect
    .element(studio.getByText('Alt text is automatic. Write one in Annotate.', { exact: true }))
    .not.toBeInTheDocument();
});

/** Undo removes the source hyperlink without changing its name. */
describe('source hyperlink undo and refusal', () => {
  test('a byline edit preserves a rejected source link together with its error', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    const before = await readChartDocument(studio);
    const link = studio.getByRole('textbox', { name: 'Source link', exact: true });
    await link.fill('ftp://x');
    await studio.userEvent.tab();
    await expect
      .element(studio.getByRole('alert'))
      .toHaveTextContent('Enter a link that starts with http:// or https://.');
    await studio.getByRole('textbox', { name: 'Byline', exact: true }).fill('Graphics desk');
    await studio.userEvent.tab();
    await expect.element(link).toHaveValue('ftp://x');
    await expect
      .element(studio.getByRole('alert'))
      .toHaveTextContent('Enter a link that starts with http:// or https://.');
    await expect.element(link).toHaveAttribute('aria-invalid', 'true');
    await link.fill('');
    await studio.userEvent.tab();
    await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
    await expect.element(link).not.toHaveAttribute('aria-invalid', 'true');
    await expectUndo(studio, 'Set the byline to “Graphics desk”');
    expect(await readChartDocument(studio)).toEqual({
      ...before,
      chrome: { ...before.chrome, byline: 'Graphics desk' },
    });
  });

  test('undoing a source link restores plain source text', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    await expect
      .element(studio.getByRole('textbox', { name: 'Source link', exact: true }))
      .toBeVisible();
    await studio
      .getByRole('textbox', { name: 'Source link', exact: true })
      .fill('https://ex.org/a');
    await studio.userEvent.tab();
    const source = preview(studio).getByRole('link', { name: /Source:/ });
    await expect.element(source).toHaveAttribute('href', 'https://ex.org/a');
    const text = (await source.findElement()).textContent ?? '';
    await studio.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.element(source).not.toBeInTheDocument();
    await expect.element(preview(studio).getByText(text, { exact: true })).toBeVisible();
  });

  test('restoring the saved source link clears a refusal', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    const link = studio.getByRole('textbox', { name: 'Source link', exact: true });
    await expect.element(link).toBeVisible();
    await link.fill('ftp://x');
    await studio.userEvent.tab();
    await expect
      .element(studio.getByRole('alert'))
      .toHaveTextContent('Enter a link that starts with http:// or https://.');
    await link.fill('');
    await studio.userEvent.tab();
    await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  });
});

describe('text normalization and alt text', () => {
  test('multiline text is normalized when committed', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    for (const name of ['Description', 'Notes', 'Alt text']) {
      await studio.getByRole('textbox', { name, exact: true }).fill('First\r\nSecond');
      await studio.userEvent.tab();
    }
    expect(await readDocument(studio)).toMatchObject({
      chrome: { subtitle: 'First\nSecond', footer: 'First\nSecond' },
      a11y: { description: 'First\nSecond' },
    });
  });

  test('pasted line breaks in single-line fields become spaces', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    for (const name of ['Title', 'Source name', 'Byline']) {
      const field = studio.getByRole('textbox', { name, exact: true });
      await field.fill('');
      const element = await field.findElement();
      element.focus();
      await paste(element, 'First\r\nSecond\nThird');
      await studio.userEvent.tab();
    }
    expect(await readDocument(studio)).toMatchObject({
      chrome: {
        title: 'First Second Third',
        source: 'First Second Third',
        byline: 'First Second Third',
      },
    });
  });

  test('whitespace alt text resets the field to its automatic placeholder', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
    await expect.element(alt).toHaveValue('');
    await alt.fill('   ');
    await studio.userEvent.tab();
    await expect.element(alt).toHaveValue('');
  });
});

const original = 'Unemployment Rate, 2019 to 2021';
const corrected = 'US unemployment, 2019–2022';

function extendedSeries() {
  const dataset = 'fred/unemployment-rate';
  const months = Array.from({ length: 48 }, (_, i) => [
    new Date(Date.UTC(2019, i, 1)).toISOString().slice(0, 10),
    i === 15 ? 14.8 : 4,
  ]);
  function series(count: number) {
    const imported = importedFromResult({
      columns: ['date', 'unemployment_rate'],
      types: ['DATE', 'DOUBLE'],
      rows: months.slice(0, count),
    });
    const sql = `SELECT date, unemployment_rate FROM "${dataset}" ORDER BY date LIMIT ${count}`;
    return openDataImportCall(
      {
        proposal: { dataset, sql, params: [], title: 'Unemployment', description: 'Monthly rates' },
        imported,
      },
      {
        pageUrl: `https://tryopendata.ai/datasets/${dataset}`,
        retrievedAt: '2026-12-02T09:30:00Z',
      },
    );
  }
  return applied(pendingTableProject(original), [
    series(36),
    {
      name: 'chartType.choose',
      input: { type: 'line', assignment: { labels: ['date'], values: ['unemployment_rate'] } },
    },
    { name: 'axis.setAffixes', input: { axis: 'y', prefix: '', suffix: '%' } },
    {
      name: 'annotation.add',
      input: { draft: { kind: 'text', x: '2020-04-01', y: '14.8', text: 'April 2020: 14.8%' } },
    },
    series(48),
  ]);
}

async function checkDescription(
  studio: Studio,
  title: string,
  authored = '',
  kind = 'Line',
  count = 48,
) {
  const field = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue(title);
  const expected = `${kind} chart showing ${title} from 2019 to 2022 (${count} data points)`;
  await expect.element(field).toHaveAttribute('placeholder', expected);
  await expect
    .poll(async () => {
      const { spec, chartType } = await savedProject();
      return [spec.chrome?.title, spec.a11y?.description ?? '', chartType, spec.data.length];
    })
    .toEqual([title, authored, kind.toLowerCase(), count]);
  const project = await savedProject();
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a chart');
  const generated = generateAltText(chart, chart.data);
  expect(generated).toBe(expected);
  const name = authored || generated;
  expect(embedDocument(project, { runtime: 'test', width: 768 }).alt).toBe(name);
  await expect.element(preview(studio).getByRole('img', { name, exact: true })).toBeVisible();
  const input = await field.findElement();
  for (const focused of [true, false]) {
    if (focused) await field.click();
    else await studio.userEvent.tab();
    expect(document.activeElement === input).toBe(focused);
    expect(input.getAttribute('placeholder')).toBe(generated);
    await expect.element(field).toBeVisible();
    await expect.element(field).toHaveValue(authored);
  }
  return generated;
}

async function requestTitleWhileFocused() {
  await findDataKeys();
  const reply = Promise.withResolvers<Response>();
  stubCustomModel([() => reply.promise, () => modelText('Title updated.')]);
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: extendedSeries(),
    viewport: { width: 1440, height: 900 },
  });
  const before = await checkDescription(studio, original);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Request', exact: true })
    .fill(`Set the title to “${corrected}”`);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const field = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  await field.click();
  reply.resolve(modelTools([{ name: 'text_set', input: { key: 'title', text: corrected } }]));
  await expect.element(studio.getByText('Title updated.', { exact: true })).toBeVisible();
  await expect.element(field).toHaveFocus();
  return { studio, before };
}

test('automatic alt text follows assistant and manual titles through history and reopening', async () => {
  const { studio, before } = await requestTitleWhileFocused();
  const canvas = studio.getByRole('main', { name: 'Canvas' });
  const undo = canvas.getByRole('button', { name: 'Undo', exact: true });
  const redo = canvas.getByRole('button', { name: 'Redo', exact: true });
  await expect
    .element(undo)
    .toHaveAccessibleDescription(`Assistant: Set the title to “${corrected}”`);
  const after = await checkDescription(studio, corrected);
  expect(after).not.toBe(before);
  await undo.click();
  expect(await checkDescription(studio, original)).toBe(before);
  await redo.click();
  expect(await checkDescription(studio, corrected)).toBe(after);
  // The manual edit must restore the assistant's title on Undo.
  const manual = 'Monthly unemployment';
  await studio.getByRole('textbox', { name: 'Title', exact: true }).fill(manual);
  await studio.userEvent.tab();
  await expect.element(undo).toHaveAccessibleDescription(`Set the title to “${manual}”`);
  const edited = await checkDescription(studio, manual);
  expect(edited).not.toBe(after);
  await undo.click();
  expect(await checkDescription(studio, corrected)).toBe(after);
  await redo.click();
  expect(await checkDescription(studio, manual)).toBe(edited);
  await studio.rerender(<p>Reopening</p>);
  await expect.element(studio.getByText('Reopening')).toBeVisible();
  await studio.rerender(<App />);
  expect(await checkDescription(studio, manual)).toBe(edited);
});

test('authored alt text wins after a title edit until the author clears it', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate', project: extendedSeries() });
  const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  const authored = 'Unemployment peaked in April 2020.';
  await alt.fill(authored);
  await studio.userEvent.tab();
  await expectUndo(studio, 'Set the alt text');
  await studio.getByRole('textbox', { name: 'Title', exact: true }).fill(corrected);
  await studio.userEvent.tab();
  await expectUndo(studio, `Set the title to “${corrected}”`);
  await checkDescription(studio, corrected, authored);
  await alt.fill('');
  await studio.userEvent.tab();
  await expectUndo(studio, 'Use automatic alt text');
  await checkDescription(studio, corrected);
});

test('automatic alt text counts edited rows and names the new chart type', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate', project: extendedSeries() });
  await checkDescription(studio, original);
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Row 1. Open row menu', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete row', exact: true }).click();
  await goToStep(studio, 'Visualize');
  await expectUndo(studio, 'Delete row 1');
  await studio.getByRole('tab', { name: 'Annotate' }).click();
  await checkDescription(studio, original, '', 'Line', 47);
  // Change the type on the edited rows so both parts of the description must be current.
  await studio.getByRole('tab', { name: 'Chart type' }).click();
  await studio
    .getByRole('grid', { name: 'Lines and areas' })
    .getByRole('row', { name: 'Area', exact: true })
    .click();
  await expectUndo(studio, 'Change chart type to Area');
  await studio.getByRole('tab', { name: 'Annotate' }).click();
  await checkDescription(studio, original, '', 'Area', 47);
});
