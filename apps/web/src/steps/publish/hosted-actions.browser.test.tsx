import { expect, test } from 'vitest';
import { holdAutosave, saveStatus } from '../../test/autosave';
import { holdChartLock } from '../../test/chart-lock';
import {
  openRentsPublish,
  publishButton,
  publishElsewhere,
  publishFromCard,
  republishButton,
  serverPublication,
} from './hosted.test-support';

test('Republish after an edit publishes the next version under the same link', async () => {
  const { server, studio } = await openRentsPublish();
  await publishFromCard(studio);
  const first = await serverPublication(server);
  await studio.getByRole('button', { name: 'Go to Embed' }).click();
  await studio.getByText('Get the data', { exact: true }).click();
  await expect
    .element(studio.getByText(/^Readers see version 1 until you publish again\./))
    .toBeVisible();
  await republishButton(studio).click();
  await expect.element(studio.getByText('Published version 2.', { exact: true })).toBeVisible();
  const second = await serverPublication(server);
  expect(second).toMatchObject({ published: true, version: 2, url: first.url, changed: false });
  expect(second.versions.map((edition) => edition.version)).toEqual([2, 1]);
  await expect
    .element(studio.getByText(/^Published\. Readers see version 2 at this link/))
    .toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'View version 1' }))
    .toHaveAttribute('href', first.versions[0]?.url);
});

test('Unpublish asks first and takes the chart down only when confirmed', async () => {
  const { server, studio } = await openRentsPublish();
  await publishFromCard(studio);
  await studio.getByRole('button', { name: 'Unpublish', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Unpublish this chart?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(await serverPublication(server)).toMatchObject({ published: true, version: 1 });
  await studio.getByRole('button', { name: 'Unpublish', exact: true }).click();
  await dialog.getByRole('button', { name: 'Unpublish', exact: true }).click();
  await expect.element(studio.getByText(/^Unpublished\. Pages that embed the chart/)).toBeVisible();
  await expect.element(publishButton(studio)).toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'View published chart' }))
    .not.toBeInTheDocument();
  // The public link is kept, so publishing again later reuses it.
  expect(await serverPublication(server)).toMatchObject({
    published: false,
    version: 1,
    snippets: null,
  });
});

test('each embed code is the server’s own and copies as shown', async () => {
  const { server, studio } = await openRentsPublish();
  await publishFromCard(studio);
  const { snippets, url } = await serverPublication(server);
  if (!snippets || !url) throw new Error('The published chart has no snippets.');
  const embed = studio.getByRole('region', { name: 'Embed code' });
  await expect.poll(() => embed.element().textContent).toBe(snippets.responsive);
  const code = studio.getByRole('radiogroup', { name: 'Code' });
  const choices = code.element();
  expect(choices.scrollWidth).toBe(choices.clientWidth);
  for (const [label, snippet] of [
    ['Iframe', snippets.iframe],
    ['Image link', snippets.image],
  ] as const) {
    await code.getByText(label, { exact: true }).click();
    await expect.poll(() => embed.element().textContent).toBe(snippet);
  }
  // The public link's block comes first, the embed code's second; Embed stays collapsed.
  const copies = studio.getByRole('button', { name: 'Copy' });
  await copies.nth(1).click();
  expect(await navigator.clipboard.readText()).toBe(snippets.image);
  await copies.nth(0).click();
  expect(await navigator.clipboard.readText()).toBe(url);
});

test('Hide from search engines asks the server for a noindex publication', async () => {
  const { server, studio } = await openRentsPublish();
  await studio.getByText('Hide from search engines', { exact: true }).click();
  await expect
    .element(studio.getByRole('checkbox', { name: 'Hide from search engines' }))
    .toBeChecked();
  await publishFromCard(studio);
  expect(await serverPublication(server)).toMatchObject({ published: true, noindex: true });
});

test('Publish pressed while an edit waits to save publishes that edit', async () => {
  holdAutosave();
  const { server, studio } = await openRentsPublish();
  await studio.getByRole('button', { name: 'Go to Embed' }).click();
  await studio.getByText('Get the data', { exact: true }).click();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saving');
  // The keyboard presses at once; a click would let the held autosave run while it lands.
  publishButton(studio).element().focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(republishButton(studio)).toBeVisible();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(await serverPublication(server)).toMatchObject({
    published: true,
    version: 1,
    changed: false,
  });
  await expect
    .element(studio.getByRole('banner').getByText('Unpublished changes'))
    .not.toBeInTheDocument();
});

test('a viewer cannot republish or take down a live chart', async () => {
  const { studio, server } = await openRentsPublish({
    before: async (server) => {
      await publishElsewhere(server, 'rents', 1, 0);
      await holdChartLock('rents');
    },
  });
  await expect
    .element(
      studio.getByText(
        'This chart is open for editing in another tab, so only that tab can publish it.',
      ),
    )
    .toBeVisible();
  await expect.element(republishButton(studio)).toBeDisabled();
  await expect
    .element(studio.getByRole('button', { name: 'Unpublish', exact: true }))
    .toBeDisabled();
  expect(await serverPublication(server)).toMatchObject({ published: true, version: 1 });
});

test('a stale takedown shows the new edition and requires confirmation again', async () => {
  const { server, studio } = await openRentsPublish();
  await publishFromCard(studio);
  await studio.getByRole('button', { name: 'Unpublish', exact: true }).click();
  await publishElsewhere(server, 'rents', 1, 1);
  await studio.getByRole('dialog').getByRole('button', { name: 'Unpublish', exact: true }).click();
  await expect
    .element(studio.getByText('Version 2 was published elsewhere. Review it before unpublishing.'))
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  expect(await serverPublication(server)).toMatchObject({ published: true, version: 2 });
  await studio.getByRole('button', { name: 'Unpublish', exact: true }).click();
  await expect.element(studio.getByRole('dialog', { name: 'Unpublish this chart?' })).toBeVisible();
});
