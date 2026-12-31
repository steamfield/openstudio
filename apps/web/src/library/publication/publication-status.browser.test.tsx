import { HttpResponse, http } from 'msw';
/** The accounts library's Status column: Draft, Published and Unpublished changes. */
import { expect, onTestFinished, test } from 'vitest';
import { SAMPLE_TITLE } from '../../test/document-menu';
import { accountsServer } from '../../test/local-server';
import { network } from '../../test/network/browser';
import { renderStudio } from '../../test/studio';
import { editChart, savePublished } from './publication.test-support';

test('the library tells a draft, a published chart and one with unpublished changes apart', async () => {
  const server = await accountsServer({ as: 'member' });
  await savePublished(server, 'rents', 'Household rents');
  const revision = await savePublished(server, 'wages', 'Weekly wages');
  await editChart(server, 'wages', revision, 'Weekly wages, revised');
  const studio = await renderStudio({ hash: '#/' });
  const list = studio.getByRole('list', { name: 'Charts' });
  const row = (title: string) => list.getByRole('listitem').filter({ hasText: title });
  await expect
    .element(row('Household rents').getByText('Published', { exact: true }))
    .toBeVisible();
  await expect
    .element(row('Weekly wages, revised').getByText('Unpublished changes', { exact: true }))
    .toBeVisible();
  await expect.element(row(SAMPLE_TITLE).getByText('Draft', { exact: true })).toBeVisible();
  await expect
    .element(row('Household rents').getByText('Unpublished changes'))
    .not.toBeInTheDocument();
  await expect
    .element(row('Weekly wages, revised').getByText('Published', { exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Sort by Status' }).click();
  await expect
    .poll(() =>
      list
        .getByRole('link')
        .elements()
        .map((link) => link.textContent),
    )
    .toEqual([SAMPLE_TITLE, 'Household rents', 'Weekly wages, revised']);
});

test('an edit to a published chart turns Published into Unpublished changes', async () => {
  const server = await accountsServer({ as: 'member' });
  const revision = await savePublished(server, 'rents', 'Household rents');
  const studio = await renderStudio({ hash: '#/' });
  const list = studio.getByRole('list', { name: 'Charts' });
  const published = list.getByRole('listitem').filter({ hasText: 'Household rents' });
  await expect.element(published.getByText('Published', { exact: true })).toBeVisible();
  await editChart(server, 'rents', revision, 'Household rents, revised');
  // Another tab's save reaches this library through the Library button's reload of the list.
  await studio.getByRole('link', { name: 'Created by me' }).click();
  const changed = list.getByRole('listitem').filter({ hasText: 'Household rents, revised' });
  await expect.element(changed.getByText('Unpublished changes', { exact: true })).toBeVisible();
});

test('a failed change check does not claim that local changes are published', async () => {
  const server = await accountsServer();
  await savePublished(server, 'rents', 'Household rents');
  network.use(
    http.get('/_studio/v1/charts/rents/publish', () => HttpResponse.json({}, { status: 503 })),
  );
  const studio = await renderStudio({ hash: '#/' });
  const row = studio.getByRole('listitem').filter({ hasText: 'Household rents' });
  await expect
    .element(row.getByText('Published, changes not checked', { exact: true }))
    .toBeVisible();
});

test('descending Status brings unpublished changes from outside the visible window to the top', async () => {
  const server = await accountsServer({ as: 'member' });
  const revision = await savePublished(server, 'rents', 'Rents');
  await editChart(server, 'rents', revision, 'Revised rents');
  for (let i = 0; i < 25; i++) await savePublished(server, `wages-${i}`, `Weekly wages ${i}`);
  const studio = await renderStudio({ hash: '#/' });
  const list = studio.getByRole('list', { name: 'Charts' });
  await expect.element(list.getByText('Published', { exact: true }).first()).toBeVisible();
  await expect.element(list.getByText('Revised rents')).not.toBeInTheDocument();
  const status = studio.getByRole('button', { name: 'Sort by Status' });
  await status.click();
  await studio.getByRole('button', { name: 'Sort by Status, ascending' }).click();
  await expect.element(list.getByRole('link').first()).toHaveTextContent('Revised rents');
  await expect
    .element(list.getByRole('listitem').first().getByText('Unpublished changes'))
    .toBeVisible();
});

test('a failed check keeps its status and order during a retry', async () => {
  const server = await accountsServer({ as: 'member' });
  await savePublished(server, 'rents', 'Household rents');
  network.use(
    http.get('/_studio/v1/charts/rents/publish', () => HttpResponse.json({}, { status: 503 })),
  );
  const studio = await renderStudio({ hash: '#/' });
  const list = studio.getByRole('list', { name: 'Charts' });
  const failed = list.getByText('Published, changes not checked', { exact: true });
  await expect.element(failed).toBeVisible();
  await studio.getByRole('button', { name: 'Sort by Status' }).click();
  await expect.element(list.getByRole('link').first()).toHaveTextContent(SAMPLE_TITLE);
  const retry = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  network.use(
    http.get('/_studio/v1/charts/rents/publish', async () => {
      retry.resolve();
      await release.promise;
      return HttpResponse.json({}, { status: 503 });
    }),
  );
  const search = studio.getByRole('textbox', { name: 'Search charts' });
  await search.fill('no results for this sentence');
  await expect.element(failed).not.toBeInTheDocument();
  await search.fill('');
  await retry.promise;
  await expect.element(failed).toBeVisible();
  await expect.element(list.getByRole('link').first()).toHaveTextContent(SAMPLE_TITLE);
});
