import { expect, test } from 'vitest';
import { openAddWithValues } from '../../test/annotate-step';
import { renderStudio } from '../../test/studio';
import { goToStep, type Studio, sectionHead } from '../../test/visualize-step';

const viewport = { width: 390, height: 844 };
const annotate = '#/visualize/annotate';

function handle(studio: Studio) {
  return studio.getByRole('button', { name: /^Editor panel, / });
}

function tabs(studio: Studio) {
  return studio.getByRole('tablist', { name: 'Visualize', exact: true });
}

function inViewport(element: Element) {
  return new Promise<boolean>((resolve) => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect();
      resolve(entry.isIntersecting);
    });
    observer.observe(element);
  });
}

test('the phone sheet starts collapsed and its handle opens and closes it', async () => {
  const studio = await renderStudio({ viewport });
  const sheet = handle(studio);
  await expect.element(sheet).toBeVisible();
  expect(await inViewport(await sheet.findElement())).toBe(true);
  await expect.element(sheet).toHaveAttribute('aria-expanded', 'false');
  await expect.element(tabs(studio)).not.toBeInTheDocument();
  await sheet.click();
  await expect.element(sheet).toHaveAttribute('aria-expanded', 'true');
  await expect.element(tabs(studio)).toBeVisible();
  await sheet.click();
  await expect.element(sheet).toHaveAttribute('aria-expanded', 'false');
  await expect.element(tabs(studio)).not.toBeInTheDocument();
});

test('Escape in the phone sheet collapses it and returns focus to the handle', async () => {
  const studio = await renderStudio({ viewport });
  await handle(studio).click();
  const selected = tabs(studio).getByRole('tab', { selected: true });
  (await selected.findElement()).focus();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(handle(studio)).toHaveAttribute('aria-expanded', 'false');
  await expect.element(handle(studio)).toHaveFocus();
});

test('Escape in a Select closes its listbox and returns focus without collapsing the phone sheet', async () => {
  const studio = await renderStudio({ viewport });
  await handle(studio).click();
  await tabs(studio).getByRole('tab', { name: 'Chart type', exact: true }).click();
  const trigger = studio.getByRole('button', { name: /\bGroup by$/ });
  await trigger.click();
  const listbox = studio.getByRole('listbox');
  await expect.element(listbox).toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(listbox).not.toBeInTheDocument();
  await expect.element(handle(studio)).toHaveAttribute('aria-expanded', 'true');
  await expect.element(trigger).toHaveFocus();
});

test('the selected tab survives collapsing and expanding the phone sheet', async () => {
  const studio = await renderStudio({ viewport });
  await handle(studio).click();
  await tabs(studio).getByRole('tab', { name: 'Annotate', exact: true }).click();
  await handle(studio).click();
  await handle(studio).click();
  await expect
    .element(tabs(studio).getByRole('tab', { selected: true }))
    .toHaveAccessibleName('Annotate');
});

test('unfinished annotation text survives collapsing and expanding the phone sheet', async () => {
  const studio = await renderStudio({ viewport, hash: annotate });
  await handle(studio).click();
  await openAddWithValues(studio);
  const text = studio.getByRole('textbox', { name: 'Text', exact: true });
  await text.fill('Unfinished annotation');
  await expect.element(text).toHaveValue('Unfinished annotation');
  await handle(studio).click();
  await expect.element(text).not.toBeInTheDocument();
  await handle(studio).click();
  await expect.element(text).toHaveValue('Unfinished annotation');
});

test('a closed section stays closed when the phone sheet reopens', async () => {
  const studio = await renderStudio({ viewport, hash: annotate });
  await handle(studio).click();
  const text = sectionHead(studio, 'Text Title, description, notes and 1 more');
  await text.click();
  await expect.element(text).toHaveAttribute('aria-expanded', 'false');
  await handle(studio).click();
  await handle(studio).click();
  await expect.element(text).toHaveAttribute('aria-expanded', 'false');
});

test('the phone sheet scrolls the last Annotate field into view on focus', async () => {
  const studio = await renderStudio({ viewport, hash: annotate });
  await handle(studio).click();
  // Tooltips is the panel's last section, so its column label is the last field.
  await sectionHead(studio, 'Tooltips Default').click();
  await studio.getByRole('button', { name: 'Add a column', exact: true }).click();
  await studio.getByRole('menu').getByRole('menuitem', { name: 'year', exact: true }).click();
  const field = studio.getByRole('textbox', { name: 'year label in the tooltip', exact: true });
  const input = await field.findElement();
  // Adding the column may scroll to it; return to the top of the sheet before checking.
  (await tabs(studio).findElement()).scrollIntoView({ block: 'start' });
  expect(await inViewport(input)).toBe(false);
  // Let the sheet handle scrolling after focus moves.
  input.focus({ preventScroll: true });
  await expect.element(field).toHaveFocus();
  await expect.poll(() => inViewport(input)).toBe(true);
});

test('the phone sheet keeps its state across Visualize, Publish and browser history', async () => {
  const studio = await renderStudio({ viewport });
  const checks = studio.getByRole('region', { name: 'Checks', exact: true });
  await handle(studio).click();
  await goToStep(studio, 'Publish');
  await expect.element(handle(studio)).toHaveAttribute('aria-expanded', 'true');
  await expect.element(checks).toBeVisible();
  await expect.element(studio.getByRole('radiogroup', { name: 'Export format' })).toBeVisible();
  await handle(studio).click();
  await expect.element(checks).not.toBeInTheDocument();
  await goToStep(studio, 'Visualize');
  await expect.element(handle(studio)).toHaveAttribute('aria-expanded', 'false');
  window.history.back();
  await expect.element(handle(studio)).toHaveAccessibleName('Editor panel, Publish');
  await expect.element(handle(studio)).toHaveAttribute('aria-expanded', 'false');
  await handle(studio).click();
  window.history.forward();
  await expect.element(handle(studio)).toHaveAccessibleName('Editor panel, Refine');
  await expect.element(handle(studio)).toHaveAttribute('aria-expanded', 'true');
});

test('the phone sheet keeps its state through a trip to Data', async () => {
  const studio = await renderStudio({ viewport });
  await handle(studio).click();
  await goToStep(studio, 'Data');
  await goToStep(studio, 'Visualize');
  await expect.element(handle(studio)).toHaveAttribute('aria-expanded', 'true');
  await handle(studio).click();
  await goToStep(studio, 'Data');
  window.history.back();
  await expect.element(handle(studio)).toHaveAccessibleName('Editor panel, Refine');
  await expect.element(handle(studio)).toHaveAttribute('aria-expanded', 'false');
});

test('Data is a page without a phone sheet', async () => {
  const studio = await renderStudio({ viewport });
  await goToStep(studio, 'Data');
  await expect.element(handle(studio)).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('main').getByRole('region', { name: 'Data', exact: true }))
    .toBeVisible();
});
