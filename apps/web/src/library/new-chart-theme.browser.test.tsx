/** Defaults apply at data/sample birth, while portable documents keep their theme. */
import { resolveTheme } from '@opendata-ai/openchart-core';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { builtInTheme, CLARITY_SNAPSHOT } from '@openstudio/core/theme/built-in';
import { chartTheme } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { openThemeStore } from '../store/open-theme-store';
import { paste } from '../test/clipboard';
import { goToStep, type Studio } from '../test/data-step';
import { RENDERED_DOWNLOAD, SAMPLE_TITLE } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { workbookFile } from '../test/xlsx-fixture';

const broadsheet = builtInTheme('broadsheet');
if (!broadsheet) throw new Error('Expected Broadsheet.');
const csv = 'name,value\nAlpha,10\nBeta,20';

async function savedProject() {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart route.');
  const { store } = await openStore();
  const record = await store.get(route.id);
  if (!record) throw new Error('Expected a saved chart.');
  return parseProject(record.body);
}

async function expectTheme(
  studio: Studio,
  theme?: StudioTheme,
  title = 'What does your data show?',
  /** A new table shows the attribution; a pasted document keeps its own. */
  watermark = theme?.footer.attribution ?? true,
) {
  await goToStep(studio, 'Visualize');
  const heading = studio
    .getByRole('region', { name: 'Chart preview' })
    .getByText(title, { exact: true });
  await expect.element(heading).toBeVisible();
  await document.fonts.ready;
  await expect
    .poll(
      () => document.fonts.check(theme ? '24px "Source Serif 4"' : '24px "Inter Variable"'),
      RENDERED_DOWNLOAD,
    )
    .toBe(true);
  await expect
    .poll(
      async () => getComputedStyle(await heading.findElement()).fontFamily.split(',')[0],
      RENDERED_DOWNLOAD,
    )
    .toBe(theme ? '"Source Serif 4"' : '"Inter Variable"');
  await expect
    .poll(async () => {
      const project = await savedProject();
      return {
        theme: chartTheme(project),
        rawTheme: project.theme,
        config: project.spec.theme,
        watermark: project.spec.watermark,
      };
    })
    .toEqual({
      theme: {
        ref: theme ? { id: theme.id, name: theme.name } : { id: 'clarity', name: 'Clarity' },
      },
      rawTheme: theme ? { ref: { id: theme.id, name: theme.name } } : undefined,
      config: theme?.config ?? CLARITY_SNAPSHOT,
      watermark,
    });
}

async function drop(studio: Studio, file: File) {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  const chooser = await studio
    .getByRole('button', { name: 'Choose a file', exact: true })
    .findElement();
  chooser.dispatchEvent(
    new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
  );
}

test.each([
  'sample',
  'paste field',
  'page paste',
  'CSV file',
  'workbook',
] as const)('a library %s starts in the browser default', async (source) => {
  const studio = await renderStudio({ hash: '#/new', themes: { defaultId: 'broadsheet' } });
  if (source === 'sample')
    await studio.getByRole('button', { name: 'Change over time', exact: true }).click();
  else if (source === 'paste field') {
    await studio.getByRole('textbox', { name: 'Or paste data' }).fill(csv);
    await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  } else if (source === 'page paste') await paste(document.body, csv);
  else if (source === 'CSV file')
    await drop(studio, new File([csv], 'data.csv', { type: 'text/csv' }));
  else {
    await drop(
      studio,
      workbookFile([
        {
          name: 'Old',
          rows: [
            ['name', 'value'],
            ['Discard', 1],
          ],
        },
        {
          name: 'Current',
          rows: [
            ['name', 'value'],
            ['Alpha', 10],
            ['Beta', 20],
          ],
        },
      ]),
    );
    const picker = studio.getByRole('dialog', { name: 'Which sheet?' });
    await picker.getByText('Current', { exact: true }).click();
    await picker.getByRole('button', { name: /^Import/ }).click();
  }
  await expectTheme(studio, broadsheet, source === 'sample' ? SAMPLE_TITLE : undefined);
});

test.each([
  'sample tile',
  'paste field',
])('a default changed after opening New chart applies to the %s at birth', async (source) => {
  const studio = await renderStudio({ hash: '#/new' });
  const field = studio.getByRole('textbox', { name: 'Or paste data' });
  await expect.element(field).toBeVisible();
  const { themes } = await openThemeStore();
  await themes.setDefaultId('broadsheet');
  if (source === 'sample tile')
    await studio.getByRole('button', { name: 'Change over time', exact: true }).click();
  else {
    await field.fill(csv);
    await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  }
  await expectTheme(studio, broadsheet, source === 'sample tile' ? SAMPLE_TITLE : undefined);
});

test('a stored default supplies its whole config and first series color', async () => {
  const stored: StudioTheme = {
    ...broadsheet,
    id: 'newsroom',
    name: 'Newsroom',
    config: {
      ...broadsheet.config,
      colors: {
        ...broadsheet.config.colors,
        categorical: ['#a12345', '#345678'],
        categoricalFill: ['#a12345', '#345678'],
      },
    },
  };
  const studio = await renderStudio({
    hash: '#/new',
    themes: { stored: [stored], defaultId: stored.id },
  });
  await studio.getByRole('button', { name: 'Spread & outliers', exact: true }).click();
  await expectTheme(studio, stored, 'Income varies within every region');
  const preview = studio.getByRole('region', { name: 'Chart preview' });
  const series = preview.getByLabelText('Data point: income=22, region=South', { exact: true });
  await expect
    .element(series)
    .toHaveAttribute('fill', resolveTheme(stored.config).colors.categorical[0]);
});

test.each([
  'paste field',
  'page paste',
  'project file',
] as const)('a library %s keeps its own Clarity theme', async (source) => {
  const project = newProject(structuredClone(revenueSpec));
  const studio = await renderStudio({ hash: '#/new', themes: { defaultId: 'broadsheet' } });
  if (source === 'project file')
    await drop(
      studio,
      new File([serializeProject(project)], 'chart.studio.json', { type: 'application/json' }),
    );
  else if (source === 'page paste') await paste(document.body, JSON.stringify(project.spec));
  else {
    await studio.getByRole('textbox', { name: 'Or paste data' }).fill(JSON.stringify(project.spec));
    await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  }
  await expectTheme(studio, undefined, SAMPLE_TITLE, false);
});

test('without a default pasted CSV starts in Clarity with the OpenChart attribution on', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await paste(document.body, csv);
  await expectTheme(studio);
});

test('a missing default opens CSV in Clarity and warns once across births', async () => {
  const csv = 'name,category\nAlpha,First\nBeta,Second';
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());
  const studio = await renderStudio({ hash: '#/new', themes: { defaultId: 'missing-newsroom' } });
  await paste(document.body, csv);
  await expectTheme(studio);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await paste(document.body, csv);
  await expectTheme(studio);
  expect(warn.mock.calls).toEqual([
    ['The default theme “missing-newsroom” is missing or cannot be read. Using no default theme.'],
  ]);
});

test.each([
  'paste field',
  'page paste',
])('a JSON %s never looks up an unusable default or warns', async (source) => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());
  const studio = await renderStudio({
    hash: '#/new',
    themes: { defaultId: `missing-for-json-${source}` },
  });
  const text = JSON.stringify(revenueSpec);
  if (source === 'page paste') await paste(document.body, text);
  else {
    await studio.getByRole('textbox', { name: 'Or paste data' }).fill(text);
    await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  }
  await expectTheme(studio, undefined, SAMPLE_TITLE, false);
  expect(warn.mock.calls).toEqual([]);
});
