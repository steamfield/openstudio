/** One layout can change without changing a different size or the original chart. */
import { expect, test } from 'vitest';
import { documentMenu, RENDERED_DOWNLOAD, renameDocument } from '../test/document-menu';
import { annotatedProject } from '../test/fixtures/annotate-projects';
import { renderStudio } from '../test/studio';
import { goToStep, readDocument } from '../test/visualize-step';

async function editing() {
  const project = annotatedProject([
    { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak', offset: { dx: 0, dy: -24 } },
  ]);
  const studio = await renderStudio({ hash: '#/visualize/annotate', project });
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  const choose = async (name: RegExp) => {
    await studio.getByRole('button', { name: /Preview size$/ }).click();
    await studio.getByRole('option', { name }).click();
  };
  await studio
    .getByRole('radiogroup', { name: 'Preview mode' })
    .getByText('Social', { exact: true })
    .click();
  return { studio, button, choose, project };
}

test('a shared rename requires Global even from the document menu', async () => {
  const { studio, button } = await editing();
  const original = await readDocument(studio);
  await renameDocument(studio, 'Monthly revenue');
  await expect.element(studio.getByText('Choose Global to change the shared chart.')).toBeVisible();
  expect(await readDocument(studio)).toEqual(original);
  await expect.element(button('Undo')).toBeDisabled();
  await button('Edit globally').click();
  await renameDocument(studio, 'Monthly revenue');
  await expect.element(documentMenu(studio, 'Monthly revenue')).toBeVisible();
  expect(await readDocument(studio)).toEqual({
    ...original,
    chrome: { ...original.chrome, title: 'Monthly revenue' },
  });
});

test('moving a note changes only this size, and resetting and undoing preserve the shared chart', async () => {
  const { studio, button, choose } = await editing();
  const original = await readDocument(studio);
  await button('Move label Peak').click();
  await studio.userEvent.keyboard('{ArrowRight}{Shift>}{ArrowDown}{/Shift}');
  const position = studio.getByText('This size · X 1 · Y -14', { exact: true });
  await expect.element(position).toBeVisible();
  await expect.element(button('Move label Peak')).toHaveFocus();
  await choose(/LinkedIn landscape/);
  await expect
    .element(studio.getByText('LinkedIn landscape · Using global settings'))
    .toBeVisible();
  await expect.element(button('Use global position for Peak')).not.toBeInTheDocument();
  await choose(/Instagram portrait/);
  await expect.element(position).toBeVisible();
  await button('Use global position for Peak').click();
  await expect
    .element(studio.getByText('Instagram portrait · Using global settings'))
    .toBeVisible();
  await button('Undo').click();
  await expect.element(position).toBeVisible();
  expect(await readDocument(studio)).toEqual(original);
});

test('Global changes the original note without removing the pinned size position', async () => {
  const { studio, button, choose } = await editing();
  await button('Move label Peak').click();
  await studio.userEvent.keyboard('{ArrowLeft}');
  await button('Edit globally').click();
  await button('Move label Peak').click();
  await studio.userEvent.keyboard('{ArrowUp}');
  expect(await readDocument(studio)).toMatchObject({
    annotations: [
      { id: 'peak', text: 'Peak', x: '2022-01-01', y: 300, offset: { dx: 0, dy: -25 } },
    ],
  });
  await choose(/Instagram square/);
  await expect.element(studio.getByRole('radio', { name: 'This size' })).toBeChecked();
  await choose(/Instagram portrait/);
  await expect.element(studio.getByText('This size · X -1 · Y -24')).toBeVisible();
});

test('Publish seeds once, keeps preview independent and respects an empty selection on return', async () => {
  const { studio, button, choose } = await editing();
  await choose(/LinkedIn landscape/);
  await goToStep(studio, 'Publish');
  const aside = studio.getByRole('complementary');
  const linkedin = aside.getByRole('checkbox', { name: 'LinkedIn landscape' });
  const portrait = aside.getByRole('checkbox', { name: 'Instagram portrait' });
  await expect.element(linkedin).toBeChecked();
  await button('Preview Instagram portrait').click();
  await expect
    .element(
      studio.getByRole('img', { name: 'Instagram portrait export preview' }),
      RENDERED_DOWNLOAD,
    )
    .toBeVisible();
  await expect.element(portrait).not.toBeChecked();
  await expect.element(linkedin).toBeChecked();
  await aside.getByText('Instagram portrait', { exact: true }).click();
  await expect.element(button('Download ZIP')).toBeEnabled();
  await aside.getByText('Instagram portrait', { exact: true }).click();
  await aside.getByText('LinkedIn landscape', { exact: true }).click();
  await button('Edit layout').click();
  await expect.element(studio.getByRole('radio', { name: 'This size' })).toBeChecked();
  await goToStep(studio, 'Publish');
  await expect.element(aside.getByText('Choose at least one size.')).toBeVisible();
  await expect.element(button('Download PNG')).toBeDisabled();
  await expect.element(portrait).not.toBeChecked();
  await expect.element(linkedin).not.toBeChecked();
});

test('offscreen undo identifies the affected size and offers a return without moving focus', async () => {
  const { studio, button, choose } = await editing();
  await button('Move label Peak').click();
  await studio.userEvent.keyboard('{ArrowRight}');
  await choose(/Instagram square/);
  await button('Undo').click();
  await expect.element(studio.getByText('Undid changes to Instagram portrait.')).toBeVisible();
  await expect.element(studio.getByText('Instagram square · Using global settings')).toBeVisible();
  await button('View Instagram portrait').click();
  await expect
    .element(studio.getByText('Instagram portrait · Using global settings'))
    .toBeVisible();
  await button('Redo').click();
  await expect.element(studio.getByText('This size · X 1 · Y -24')).toBeVisible();
});
