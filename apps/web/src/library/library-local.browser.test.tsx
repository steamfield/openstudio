/** Location copy and folder files through the real library and local server. */
import { serializeProject } from '@openstudio/core/project';
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { passthrough } from 'msw';
import { expect, onTestFinished, test } from 'vitest';
import { openStore } from '../store/open-store';
import { network } from '../test/network/browser';
import { holdStudioRequest, localRoute } from '../test/network/studio-server';
import { emulateReducedMotion } from '../test/reduced-motion';
import { renderStudio } from '../test/studio';

function wholeText(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
}

test('the library waits for the project list before showing counts and charts', async () => {
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  const studio = await renderStudio({
    store: 'local',
    hash: '#/',
    project: titledChart('District enrollment'),
    beforeMount() {
      network.use(holdStudioRequest('/projects', release.promise, { method: 'GET' }));
    },
  });
  const status = studio.getByRole('status', { name: 'Loading charts and projects' });
  const all = studio.getByRole('link', { name: 'All charts', exact: true });
  await expect.element(status).toBeVisible();
  await expect.element(all).toMatchTextContent(/^All charts$/);
  await expect
    .element(studio.getByText('A project holds the charts for one story.'))
    .not.toBeInTheDocument();
  release.resolve();
  await expect
    .element(studio.getByRole('list', { name: 'Charts' }).getByRole('link'))
    .toHaveTextContent('District enrollment');
  await expect.element(all).toMatchTextContent(/^All charts1$/);
  await expect.element(status).not.toBeInTheDocument();
});

test.each(['normal', 'reduced'])(
  'a slow chart keeps a way back and dismisses its status with %s motion',
  async (motion) => {
    if (motion === 'reduced') await emulateReducedMotion();
    const studio = await renderStudio({
      store: 'local',
      hash: '#/',
      project: titledChart('Enrollment'),
    });
    const link = studio.getByRole('link', { name: 'Enrollment', exact: true });
    const id = (await link.findElement()).getAttribute('href')?.split('/')[2];
    const release = Promise.withResolvers<void>();
    onTestFinished(() => release.resolve());
    network.use(holdStudioRequest(`/charts/${id}`, release.promise, { method: 'GET' }));
    await link.click();
    const status = studio.getByRole('status', { name: 'Opening chart' });
    await expect.element(status).toBeVisible();
    await expect
      .element(studio.getByRole('link', { name: 'OpenStudio' }))
      .toHaveAttribute('href', '#/');
    // Let the entrance finish before releasing the read. Watch only fades of this status.
    const label = status.element();
    await Promise.all(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation instanceof CSSTransition &&
            animation.effect instanceof KeyframeEffect &&
            animation.effect.target?.contains(label),
        )
        .map((animation) => animation.finished),
    );
    const fades: number[] = [];
    function record(event: TransitionEvent) {
      if (
        event.propertyName === 'opacity' &&
        event.target instanceof Element &&
        event.target.contains(label) &&
        getComputedStyle(event.target).opacity === '0'
      )
        fades.push(event.elapsedTime);
    }
    document.addEventListener('transitionend', record);
    onTestFinished(() => document.removeEventListener('transitionend', record));
    release.resolve();
    await expect
      .element(studio.getByRole('button', { name: 'Enrollment, document menu' }))
      .toBeVisible();
    await expect.element(status).not.toBeInTheDocument();
    expect(fades).toEqual(motion === 'reduced' ? [] : [0.15]);
  },
);

const locations = [undefined, 'local'] as const;

test.each(locations)('the library names its storage location (%s)', async (store) => {
  const studio = await renderStudio({ store, hash: '#/' });
  const library = studio.getByRole('navigation', { name: 'Library' });
  const sentence = studio.local
    ? `Stored in ${studio.local.folder}/charts.`
    : 'Stored in this browser. Back up to keep them safe.';
  await expect.element(library.getByText(sentence, { exact: true })).toBeVisible();
  await expect.element(library.getByRole('status')).not.toBeInTheDocument();
});

test.each(locations)('a missing routed chart names its storage location (%s)', async (store) => {
  const studio = await renderStudio({ store, hash: '#/chart/missing/data' });
  const library = studio.getByRole('main');
  await expect
    .element(library.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await expect
    .element(
      library.getByText(
        store ? 'That chart is not in the folder.' : 'That chart is not in this browser.',
        { exact: true },
      ),
    )
    .toBeVisible();
});

test.each(locations)(
  'a row action on a removed chart names its storage location (%s)',
  async (store) => {
    const project = titledChart('Removed chart');
    const requested = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    onTestFinished(() => release.resolve());
    let heldPath: string | undefined;
    if (store === 'local') {
      network.use(
        localRoute(
          'GET',
          (path) => path === heldPath,
          async () => {
            requested.resolve();
            await release.promise;
            return passthrough();
          },
        ),
      );
    }
    const studio = await renderStudio({ store, project, hash: '#/' });
    const library = studio.getByRole('main');
    await expect
      .element(library.getByRole('link', { name: 'Removed chart', exact: true }))
      .toBeVisible();
    const { store: charts } = await openStore();
    const meta = (await charts.list()).find((meta) => meta.title === 'Removed chart');
    if (!meta) throw new Error('Expected the seeded chart.');
    if (store === 'local') {
      heldPath = `/_studio/v1/charts/${meta.id}`;
      await library.getByRole('button', { name: 'Actions for Removed chart', exact: true }).click();
      await studio.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
      await requested.promise;
      await charts.delete(meta.id, Date.now());
      await expect
        .element(library.getByRole('link', { name: 'Removed chart', exact: true }))
        .not.toBeInTheDocument();
      release.resolve();
    } else {
      await charts.delete(meta.id, Date.now());
      await library.getByRole('button', { name: 'Actions for Removed chart', exact: true }).click();
      await studio.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
    }
    await expect
      .element(library.getByRole('alert'))
      .toMatchTextContent(
        wholeText(
          `Could not duplicate the chart. This chart is no longer in ${store ? 'the folder' : 'this browser'}. Refresh the list.`,
        ),
      );
  },
);

test.each([
  { names: ['Jobs Report.studio.json'] },
  { names: ['Jobs Report.studio.json', 'conflicted copy.studio.json'] },
])('misnamed files are listed with the rename step (%j)', async ({ names }) => {
  const studio = await renderStudio({ store: 'local', hash: '#/new' });
  if (!studio.local) throw new Error('Expected the local server.');
  for (const name of names)
    await studio.local.writeFile(`charts/${name}`, serializeProject(titledChart('Hidden file')));
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const notice = studio.getByRole('main').getByRole('status');
  await expect
    .element(notice)
    .toMatchTextContent(
      wholeText(
        `${names.length === 1 ? '1 file in charts was not opened' : '2 files in charts were not opened'}Rename ${names.length === 1 ? 'it' : 'them'} to letters, digits and dashes.${names.join('')}`,
      ),
    );
  expect(
    notice
      .getByRole('list', { name: 'Files not opened' })
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(names);
  await expect.element(notice.getByRole('button')).not.toBeInTheDocument();
});

test('a linked file is damaged with no raw download while a damaged file keeps it', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/new' });
  if (!studio.local) throw new Error('Expected the local server.');
  await studio.local.writeFile(
    'target.studio.json',
    serializeProject(titledChart('Linked target')),
  );
  await studio.local.link('target.studio.json', 'charts/rainfall.studio.json');
  await studio.local.writeFile('charts/broken.studio.json', '{ damaged');
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const rows = studio.getByRole('list', { name: 'Charts', exact: true });
  const linked = rows.getByRole('listitem').filter({ hasText: 'Linked files are not opened.' });
  const damaged = rows
    .getByRole('listitem')
    .filter({ hasText: "This chart's file is damaged and cannot be opened here." });
  await expect
    .element(linked)
    .toMatchTextContent(
      wholeText('Untitled chartLinked files are not opened.No projectDamagedEdited just now'),
    );
  await expect
    .element(linked.getByRole('button', { name: 'Download raw file' }))
    .not.toBeInTheDocument();
  await expect
    .element(damaged.getByRole('button', { name: 'Download raw file', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText('3 charts, 2 damaged', { exact: true })).toBeVisible();
});
