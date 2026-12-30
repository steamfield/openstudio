/** Editor births resolve defaults without retheming portable or duplicated documents. */

import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { builtInTheme, CLARITY_SNAPSHOT } from '@openstudio/core/theme/built-in';
import { chartTheme } from '@openstudio/core/theme/chart-theme';
// Historical first-run sample pins Clarity, its exact title, and the raw/edited sample JSON paths.
import { newChartMeta } from '@openstudio/library/chart-record';
import { openDB } from 'idb';
import { useEffect, useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { App } from '../../app/App';
import { RecoveryBoundary } from '../../app/RecoveryBoundary';
import { parseAppRoute } from '../../app/routes';
import { StoreProvider, useThemeStore } from '../../app/StoreProvider';
import { openStore } from '../../store/open-store';
import { THEMES_DB } from '../../store/open-theme-store';
import {
  choose,
  documentAction,
  goToStep,
  importData,
  openImport,
  type Studio,
} from '../../test/data-step';
import { documentTrigger, RENDERED_DOWNLOAD, SAMPLE_TITLE } from '../../test/document-menu';
import { savedProject } from '../../test/opened-chart-id';
import { renderStudio } from '../../test/studio';
import { chooseSample, pressSample } from '../../test/visualize-step';
import { workbookFile } from '../../test/xlsx-fixture';

function requiredBroadsheet() {
  const theme = builtInTheme('broadsheet');
  if (!theme) throw new Error('Expected Broadsheet.');
  return theme;
}
const broadsheet = requiredBroadsheet();
const csv = 'name,value\nAlpha,10\nBeta,20';

async function expectTheme(studio: Pick<Studio, 'getByRole'>, themed: boolean, title: string) {
  const titleText = studio
    .getByRole('region', { name: 'Chart preview' })
    .getByText(title, { exact: true });
  await expect.element(titleText).toBeVisible();
  await document.fonts.ready;
  await expect
    .poll(
      () =>
        document.fonts.check(
          themed ? '24px "Source Serif 4"' : '24px "Schibsted Grotesk Variable"',
        ),
      RENDERED_DOWNLOAD,
    )
    .toBe(true);
  await expect
    .poll(
      async () => getComputedStyle(await titleText.findElement()).fontFamily.split(',')[0],
      RENDERED_DOWNLOAD,
    )
    .toBe(themed ? '"Source Serif 4"' : '"Schibsted Grotesk Variable"');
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
        ref: themed ? { id: 'broadsheet', name: 'Broadsheet' } : { id: 'clarity', name: 'Clarity' },
      },
      rawTheme: themed ? { ref: { id: 'broadsheet', name: 'Broadsheet' } } : undefined,
      config: themed ? broadsheet.config : CLARITY_SNAPSHOT,
      watermark: themed,
    });
}

test.each(['CSV', 'workbook', 'sample'] as const)(
  'an editor %s starts in Broadsheet',
  async (source) => {
    const studio = await renderStudio({ themes: { defaultId: 'broadsheet' } });
    const before = parseAppRoute(location.hash);
    if (source === 'sample') await chooseSample(studio, 'Change over time');
    else {
      if (source === 'CSV') await importData(studio, csv);
      else {
        const dialog = await openImport(studio);
        await choose(studio, 'Import action', 'Start a new chart', dialog);
        const transfer = new DataTransfer();
        transfer.items.add(
          workbookFile([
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
        const chooser = await dialog
          .getByRole('button', { name: 'Choose a local file', exact: true })
          .findElement();
        chooser.dispatchEvent(
          new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
        );
        await expect.element(dialog).not.toBeInTheDocument();
      }
      await goToStep(studio, 'Visualize');
    }
    await expectTheme(
      studio,
      true,
      source === 'sample' ? SAMPLE_TITLE : 'What does your data show?',
    );
    expect(parseAppRoute(location.hash)).not.toEqual(before);
  },
);

test.each(['pasted JSON', 'edited JSON', 'duplicate'] as const)(
  'an editor %s keeps Clarity with Broadsheet as default',
  async (source) => {
    const studio = await renderStudio({ themes: { defaultId: 'broadsheet' } });
    const before = parseAppRoute(location.hash);
    let title = SAMPLE_TITLE;
    if (source === 'pasted JSON') await importData(studio, JSON.stringify(revenueSpec));
    else if (source === 'edited JSON') {
      await documentAction(studio, 'View JSON');
      const dialog = studio.getByRole('dialog', { name: 'Portable JSON document' });
      const spec = {
        ...structuredClone(revenueSpec),
        data: revenueSpec.data.slice(0, 5),
        chrome: { title: 'Edited rows' },
      };
      title = 'Edited rows';
      await dialog.getByRole('textbox', { name: 'JSON spec' }).fill(JSON.stringify(spec));
      await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();
      await expect.element(dialog).not.toBeInTheDocument();
    } else {
      await documentTrigger(studio).click();
      await studio.getByRole('button', { name: 'Duplicate', exact: true }).click();
      await expect.poll(() => parseAppRoute(location.hash)).not.toEqual(before);
    }
    await goToStep(studio, 'Visualize');
    await expectTheme(studio, false, title);
    expect(parseAppRoute(location.hash)).not.toEqual(before);
  },
);

/** An unrecoverable React render, after the real theme store has been made ready. */
function CrashedChart({ memory }: { memory: boolean }) {
  const { themes } = useThemeStore();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (memory && themes.kind !== 'memory') throw new Error('Expected memory fallback.');
    void (memory ? themes.setDefaultId('broadsheet') : Promise.resolve()).then(() =>
      setReady(true),
    );
  }, [memory, themes]);
  if (ready) throw new Error('The test chart could not render.');
  return null;
}

test.each([false, true])(
  'restarting the recovery example applies the default (memory: %s)',
  async (memory) => {
    const studio = await renderStudio({ themes: { defaultId: 'broadsheet' } });
    await studio.unmount();
    const original = IDBFactory.prototype.open;
    const open = vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(function (
      this: IDBFactory,
      name,
      version,
    ) {
      if (memory && name === THEMES_DB)
        throw new DOMException('Theme storage unavailable', 'SecurityError');
      return original.call(this, name, version);
    });
    onTestFinished(() => open.mockRestore());
    const recovery = await render(
      <StoreProvider>
        <RecoveryBoundary>
          <CrashedChart memory={memory} />
        </RecoveryBoundary>
      </StoreProvider>,
    );
    const before = location.hash;
    await recovery.getByRole('button', { name: 'Restart with an example', exact: true }).click();
    await expect.poll(() => location.hash).not.toBe(before);
    open.mockRestore();
    await recovery.unmount();
    const reopened = await render(<App />);
    await expectTheme(reopened, true, SAMPLE_TITLE);
  },
);

test('an earlier install’s first-run example stays Clarity even when a default exists', async () => {
  const studio = await renderStudio({
    hash: '#/',
    empty: true,
    themes: { defaultId: 'broadsheet' },
  });
  await studio.unmount();
  const { store } = await openStore();
  const sample = newProject(structuredClone(revenueSpec));
  await store.put({
    meta: { ...newChartMeta(sample, 100), id: 'revenue-sample' },
    body: serializeProject(sample),
  });
  localStorage.clear();
  const fresh = await render(<App />);
  await fresh.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expectTheme(fresh, false, SAMPLE_TITLE);
  expect((await savedProject()).spec).toEqual(newProject(structuredClone(revenueSpec)).spec);
});

/** Keeps the real settings read queued behind another tab's transaction. */
async function holdThemeRead() {
  const db = await openDB(THEMES_DB);
  const transaction = db.transaction('settings', 'readwrite');
  const deadline = performance.now() + 10_000;
  let released = false;
  const held = (async () => {
    try {
      while (!released && performance.now() < deadline) await transaction.store.count();
      await transaction.done;
      return released;
    } finally {
      db.close();
    }
  })();
  const release = async () => {
    released = true;
    if (!(await held))
      throw new Error('The test did not release the theme read before its deadline.');
  };
  onTestFinished(release);
  return release;
}

test.each(['CSV import', 'sample'])(
  'a pending %s still creates the chart without stealing later library navigation',
  async (source) => {
    const studio = await renderStudio({ hash: '#/data', themes: { defaultId: 'broadsheet' } });
    const { store } = await openStore();
    const initial = await store.list();
    const from = location.hash;
    const release = await holdThemeRead();
    if (source === 'sample') await pressSample(studio, 'Change over time');
    else {
      const dialog = await openImport(studio);
      await choose(studio, 'Import action', 'Start a new chart', dialog);
      await dialog.getByRole('textbox', { name: 'Or paste data' }).fill(csv);
      await dialog.getByRole('button', { name: 'Create new chart', exact: true }).click();
    }
    expect(location.hash).toBe(from);
    // The import dialog is modal; changing the URL also covers leaving through browser history.
    location.hash = '#/';
    await expect
      .element(studio.getByRole('link', { name: 'New chart', exact: true }))
      .toBeVisible();
    await release();
    await expect
      .poll(async () => {
        const charts = (await store.list()).filter(
          ({ id }) => !initial.some((chart) => chart.id === id),
        );
        return Promise.all(
          charts.map(async ({ id }) => {
            const record = await store.get(id);
            if (!record) throw new Error('Expected the new chart body.');
            const project = parseProject(record.body);
            return {
              title: project.spec.chrome?.title,
              theme: project.theme,
              config: project.spec.theme,
            };
          }),
        );
      })
      .toEqual([
        {
          title: source === 'sample' ? SAMPLE_TITLE : 'What does your data show?',
          theme: { ref: { id: 'broadsheet', name: 'Broadsheet' } },
          config: broadsheet.config,
        },
      ]);
    expect(location.hash).toBe('#/');
    await expect
      .element(studio.getByRole('link', { name: 'New chart', exact: true }))
      .toBeVisible();
  },
);
