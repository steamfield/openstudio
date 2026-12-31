/** Exercises the target through the real composer, editor and saved request path. */
import { newProject, updateSpec } from '@openstudio/core/project';
import { refineProject, singleLineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable, tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { afterEach, expect, it } from 'vitest';
import { connectEndpoint, recordedReply } from '../test/assistant';
import { bar, outlinedBars } from '../test/branches';
import { clickOnlyLine } from '../test/canvas-step';
import { goToTab } from '../test/data-step';
import { annotatedProject } from '../test/fixtures/annotate-projects';
import { branchesProject } from '../test/fixtures/branches-projects';
import { type ModelBody, modelText, stubCustomModel } from '../test/network/models';
import { emulateReducedMotion } from '../test/reduced-motion';
import { renderStudio } from '../test/studio';
import { preview, readDocument } from '../test/visualize-step';
import {
  connectedSession,
  expectTranscript,
  liveEditorDeps,
  TEST_MODEL,
} from './assistant-session.test-support';
import { forgetKey } from './keys/vault';

afterEach(async () => {
  await forgetKey('custom');
});

const spec = tableSpec([{ Year: '2024', Income: 104828 }], { chrome: { title: 'Income by year' } });
const project = newProject(spec);

async function openTable() {
  const studio = await renderStudio({ project, viewport: { width: 1440, height: 900 } });
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  const composer = studio.getByRole('region', { name: 'Assistant request' });
  const header = preview(studio).getByRole('button', { name: 'Year', exact: true });
  return { studio, request, composer, header };
}

function sentSelections({ messages }: ModelBody) {
  return messages
    .filter(({ role }) => role === 'user')
    .flatMap(({ content }) =>
      String(content)
        .split('\n')
        .filter((line) => line.startsWith('Selected:')),
    );
}

it('a selected note keeps its name in the sent request after reopening', async () => {
  stubCustomModel([() => modelText('Read it.')]);
  const studio = await renderStudio({
    project: annotatedProject(),
    viewport: { width: 1440, height: 900 },
  });
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await preview(studio).getByText('Peak', { exact: true }).click();
  await request.fill('Which note?');
  await studio.userEvent.keyboard('{Enter}');
  const message = studio.getByRole('log').getByRole('article', { name: 'Your request' });
  await expect.element(message).toHaveTextContent('Selected: the note “Peak”Which note?');
  await expect.element(studio.getByRole('log')).toHaveAttribute('aria-busy', 'false');
  const hash = location.hash;
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.element(studio.getByRole('heading', { name: 'All charts' })).toBeVisible();
  location.hash = hash;
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(message).toHaveTextContent('Selected: the note “Peak”Which note?');
});

it('a pointer selection sends only the latest target after focus moves to the request', async () => {
  const { bodies } = stubCustomModel(
    recordedReply({
      name: 'tableColumn.setHeading',
      input: { ref: 'column:Year', heading: 'Survey year' },
    }),
  );
  const { studio, request, composer, header } = await openTable();
  await preview(studio).getByRole('button', { name: 'Income', exact: true }).click();
  await expect.element(composer.getByText('Selected: Income', { exact: true })).toBeVisible();
  await header.click();
  await request.fill('Rename this column to Survey year.');
  await expect.element(request).toHaveAccessibleDescription('Selected: Year');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(composer.getByText('Selected: Survey year', { exact: true })).toBeVisible();
  expect(sentSelections(bodies[0])).toEqual(['Selected: "column:Year"']);
  expect(await readDocument(studio)).toEqual({
    ...spec,
    columns: [{ key: 'Year', label: 'Survey year' }, { key: 'Income' }],
  });
  const undo = studio
    .getByRole('main', { name: 'Canvas' })
    .getByRole('button', { name: 'Undo', exact: true });
  await expect
    .element(undo)
    .toHaveAccessibleDescription('Assistant: Set the Year column heading to “Survey year”');
});

it('removal keeps the inspector open and keyboard selection of the same column restores it', async () => {
  stubCustomModel([]);
  const { studio, request, composer, header } = await openTable();
  await header.click();
  const label = composer.getByText('Selected: Year', { exact: true });
  await expect.element(label).toBeVisible();
  await composer.getByRole('button', { name: 'Remove Year from request' }).click();
  await expect.element(request).toHaveFocus();
  await expect.element(label).not.toBeInTheDocument();
  await expect.element(header).toHaveAttribute('aria-pressed', 'true');
  await expect.element(studio.getByRole('textbox', { name: 'Column heading' })).toHaveValue('Year');
  const year = studio
    .getByRole('grid', { name: 'Columns' })
    .getByRole('button', { name: 'Year', exact: true });
  (await year.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(label).toBeVisible();
});

it('Retry refuses an unreadable saved target before contacting the model', async () => {
  const { bodies } = stubCustomModel([() => modelText()], {
    models: () => Response.json({ data: [{ id: TEST_MODEL }] }),
  });
  const session = await connectedSession(liveEditorDeps(project));
  const request = { role: 'you', text: 'Rename this column', context: 'column:' } as const;
  const failed = {
    role: 'assistant' as const,
    text: '',
    status: 'failed' as const,
    changes: [],
    error: 'Offline',
  };
  session.replaceRecord({
    sendRows: false,
    transcript: {
      entries: [
        { ...request, id: 'question' },
        { ...failed, id: 'answer' },
      ],
    },
  });
  session.retry('answer');
  await expect.poll(() => session.view().running).toBe(false);
  expectTranscript(session, [
    request,
    failed,
    request,
    {
      ...failed,
      error: 'That selection is no longer available. Select it again.',
    },
  ]);
  expect(bodies).toEqual([]);
});

it('a table column replaces the chart title as the only selection sent', async () => {
  const { bodies } = stubCustomModel([() => modelText('Read it.')]);
  const chart = chartProject('line', {
    title: 'Income by year',
    refine: 0,
    table: dataTable(
      [
        { Year: '2023', Income: 102000 },
        { Year: '2024', Income: 104828 },
      ],
      {
        roles: { labels: ['Year'], values: ['Income'] },
      },
    ),
  });
  const studio = await renderStudio({ project: chart, viewport: { width: 1440, height: 900 } });
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await preview(studio).getByText('Income by year', { exact: true }).click();
  await expect.element(request).toHaveAccessibleDescription('Selected: the title');
  await studio.getByRole('tab', { name: 'Chart type' }).click();
  await studio
    .getByRole('grid', { name: 'Tables and maps' })
    .getByRole('row', { name: 'Table', exact: true })
    .click();
  await preview(studio).getByRole('button', { name: 'Year', exact: true }).click();
  await request.fill('Which column?');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByText('Read it.', { exact: true })).toBeVisible();
  expect(studio.getByRole('article', { name: 'Your request' }).element().textContent).toBe(
    'Selected: the Year columnWhich column?',
  );
  expect(bodies.flatMap(sentSelections)).toEqual(['Selected: "column:Year"']);
});

it('hiding the draft column stops Send before the provider sees the request', async () => {
  const { bodies } = stubCustomModel([() => modelText()]);
  const { studio, request, composer, header } = await openTable();
  await header.click();
  await request.fill('Rename this column.');
  const show = studio.getByRole('checkbox', { name: 'Show Year', exact: true });
  (await show.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect
    .element(composer.getByText('Selected: Year (unavailable)', { exact: true }))
    .toBeVisible();
  await composer.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(
      studio.getByText('That column is no longer in the table. Select it again.', { exact: true }),
    )
    .toBeVisible();
  expect(bodies).toEqual([]);
});

it('editing a failed request restores its original column and rechecks it before sending', async () => {
  const { bodies } = stubCustomModel([
    () => Response.json({ error: { message: 'Invalid request' } }, { status: 400 }),
  ]);
  const { studio, request, composer, header } = await openTable();
  await header.click();
  await request.fill('Rename this column.');
  await studio.userEvent.keyboard('{Enter}');
  const edit = studio.getByRole('button', { name: 'Edit request', exact: true });
  await expect.element(edit).toBeEnabled();
  await composer.getByRole('button', { name: 'Remove Year from request' }).click();
  await edit.click();
  await expect.element(request).toHaveAccessibleDescription('Selected: Year');
  const show = studio.getByRole('checkbox', { name: 'Show Year', exact: true });
  (await show.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect
    .element(composer.getByText('Selected: Year (unavailable)', { exact: true }))
    .toBeVisible();
  await composer.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(
      studio.getByText('That column is no longer in the table. Select it again.', { exact: true }),
    )
    .toBeVisible();
  expect(bodies).toHaveLength(1);
});

it('the sent request names the selected series as the composer does', async () => {
  stubCustomModel([() => modelText('Read it.')]);
  const studio = await renderStudio();
  await connectEndpoint(studio);
  await preview(studio)
    .getByRole('list', { name: 'Endpoint labels' })
    .getByText('Amazon', { exact: true })
    .click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveAccessibleDescription('Selected: the Amazon series');
  await request.fill('Which line?');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.getByRole('article', { name: 'Your request' }))
    .toHaveTextContent('Selected: the Amazon seriesWhich line?');
});

it('a request about the only line on a chart reaches the model, also after an edit', async () => {
  const { bodies } = stubCustomModel([() => modelText('Read it.'), () => modelText('Again.')]);
  await emulateReducedMotion();
  const studio = await renderStudio({
    project: singleLineProject(),
    viewport: { width: 1440, height: 900 },
  });
  await connectEndpoint(studio);
  await clickOnlyLine(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveAccessibleDescription('Selected: the revenue series');
  await request.fill('Which line?');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByText('Read it.', { exact: true })).toBeVisible();
  const color = studio.getByRole('textbox', { name: 'Chart color', exact: true });
  await color.fill('#123456');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(color).toHaveValue('#123456');
  await expect.element(request).toHaveAccessibleDescription('Selected: the revenue series');
  await request.fill('And now?');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByText('Again.', { exact: true })).toBeVisible();
  expect(sentSelections(bodies[0])).toEqual(['Selected: "series:revenue"']);
  expect(bodies).toHaveLength(2);
});

it('a request about a selected line reaches the model after the line becomes an area', async () => {
  const { bodies } = stubCustomModel([() => modelText('Read it.')]);
  await emulateReducedMotion();
  const studio = await renderStudio({
    project: singleLineProject(),
    viewport: { width: 1440, height: 900 },
  });
  await connectEndpoint(studio);
  await clickOnlyLine(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveAccessibleDescription('Selected: the revenue series');
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Lines and areas', exact: true })
    .getByRole('row', { name: 'Area', exact: true })
    .click();
  const area = preview(studio).getByLabelText(/^Area with 2 data points$/i);
  await expect.element(area).toBeInTheDocument();
  const bounds = (await area.findElement()).getBoundingClientRect();
  const canvas = preview(studio).element().getBoundingClientRect();
  // Low in the middle is inside the fill, well under its edge line.
  await preview(studio).click({
    position: {
      x: bounds.left + bounds.width / 2 - canvas.left,
      y: bounds.bottom - bounds.height / 4 - canvas.top,
    },
  });
  await expect.element(request).toHaveAccessibleDescription('Selected: the revenue series');
  await request.fill('Which area?');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByText('Read it.', { exact: true })).toBeVisible();
  expect(sentSelections(bodies[0])).toEqual(['Selected: "series:revenue"']);
});

it('pressing a bar after its selected note was removed lets the request go through', async () => {
  const branches = branchesProject();
  const { bodies } = stubCustomModel([() => modelText('Read it.')]);
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: updateSpec(branches, {
      ...branches.spec,
      annotations: [{ id: 'busiest', type: 'text', x: 8700, y: 'Central', text: 'Busiest' }],
    } as typeof branches.spec),
    viewport: { width: 1440, height: 900 },
  });
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await preview(studio).getByText('Busiest', { exact: true }).click();
  await expect.element(request).toHaveAccessibleDescription('Selected: the note “Busiest”');
  await studio.getByRole('button', { name: 'Remove Busiest', exact: true }).click();
  await expect
    .element(request)
    .toHaveAccessibleDescription(
      'You removed the note “Busiest”. Undo or remove it from the request.',
    );
  await bar(studio, 'Central: 8.7k').click();
  await expect.element(request).not.toHaveAccessibleDescription(/You removed the note/);
  await request.fill('Which branch is this?');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByText('Read it.', { exact: true })).toBeVisible();
  expect(bodies).toHaveLength(1);
});

it('removing the selected note explains what happened and Undo restores its name', async () => {
  stubCustomModel([]);
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: annotatedProject(),
    viewport: { width: 1440, height: 900 },
  });
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await preview(studio).getByText('Peak', { exact: true }).click();
  await expect.element(request).toHaveAccessibleDescription('Selected: the note “Peak”');
  await request.fill('Move this note');
  await studio.getByRole('button', { name: 'Remove Peak', exact: true }).click();
  await expect
    .element(request)
    .toHaveAccessibleDescription(
      'You removed the note “Peak”. Undo or remove it from the request.',
    );
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(request).toHaveAccessibleDescription('Selected: the note “Peak”');
  await expect.element(request).toHaveValue('Move this note');
});

it.each([
  {
    series: 'Beta',
    swatch: 'Beta color',
    label: '2024-01-01, Beta: 35',
    hash: '#/visualize/annotate',
  },
  {
    series: 'blank',
    swatch: 'Blank series color',
    label: '2024-01-01, : 35',
    hash: '#/visualize/refine',
  },
])(
  'a stacked segment keeps the $series series selected for color edits and the assistant through Undo',
  async ({ series, swatch, label, hash }) => {
    stubCustomModel([]);
    const project = refineProject(
      'stacked-column',
      series === 'blank'
        ? 'year,company,revenue\n2023-01-01,Acme,20\n2023-01-01,,30\n2024-01-01,Acme,25\n2024-01-01,,35'
        : undefined,
    );
    const studio = await renderStudio({ project, hash, viewport: { width: 1440, height: 900 } });
    await connectEndpoint(studio);
    const request = studio.getByRole('textbox', { name: 'Request', exact: true });
    // The value label occupies the middle of each segment.
    await preview(studio)
      .getByLabelText(label, { exact: true })
      .click({ position: { x: 12, y: 12 } });
    const color = studio.getByRole('textbox', { name: swatch, exact: true });
    await expect.element(color).toHaveFocus();
    const chip = `Selected: the ${series} series`;
    await expect.element(request).toHaveAccessibleDescription(chip);
    await expect.poll(() => outlinedBars(studio)).toEqual([[label]]);
    const original = ((await color.findElement()) as HTMLInputElement).value;
    await color.fill('#123456');
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(color).toHaveValue('#123456');
    const undo = studio.getByRole('button', { name: 'Undo', exact: true });
    await expect
      .element(undo)
      .toHaveAccessibleDescription(`Set the ${series} series color to #123456`);
    await undo.click();
    await expect.element(color).toHaveValue(original);
    await expect.element(request).toHaveAccessibleDescription(chip);
    await expect.poll(() => outlinedBars(studio)).toEqual([[label]]);
  },
);
