import { expect, test } from 'vitest';
import { cdp, type Locator } from 'vitest/browser';
import { echo, renderSpecimen } from './specimen.browser';

async function tap(control: Locator) {
  const element = await control.findElement();
  element.scrollIntoView({ block: 'center', inline: 'nearest' });
  const rect = element.getBoundingClientRect();
  const frame = window.frameElement?.getBoundingClientRect();
  const x = (frame?.left ?? 0) + rect.left + rect.width / 2;
  const y = (frame?.top ?? 0) + rect.top + rect.height / 2;
  await cdp().send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp().send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('Select chooses by keyboard type-ahead and returns focus', async () => {
  const { studio, block } = await renderSpecimen('Select');
  const trigger = block.getByRole('button', { name: /Measure/ });
  const listbox = studio.getByRole('listbox');

  await expect.element(trigger).toMatchTextContent(/Choose a field/);
  (await trigger.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(listbox).toBeVisible();
  await studio.userEvent.keyboard('no');
  await expect.element(listbox.getByRole('option', { name: /^Note/ })).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(listbox).not.toBeInTheDocument();
  await expect.element(trigger).toMatchTextContent(/Note/);
  await expect.element(trigger).toHaveFocus();
  await expect.element(echo(block, 'Measure')).toMatchTextContent(/^note$/);
});

async function openSelectByTap() {
  const { studio, block } = await renderSpecimen('Select', { width: 390, height: 844 });
  const trigger = block.getByRole('button', { name: /Measure/ });
  const listbox = studio.getByRole('listbox');

  await expect.element(trigger).toMatchTextContent(/Choose a field/);
  await tap(trigger);
  await expect.element(listbox).toBeVisible();
  return { block, listbox, trigger };
}

test('Select exposes the disabled option on a phone', async () => {
  const { listbox } = await openSelectByTap();
  await expect
    .element(listbox.getByRole('option', { name: /Custom order/ }))
    .toHaveAttribute('aria-disabled', 'true');
});

test('Select chooses an enabled option by tap on a phone', async () => {
  const { block, listbox, trigger } = await openSelectByTap();
  await tap(listbox.getByRole('option', { name: /^Rate/ }));
  await expect.element(listbox).not.toBeInTheDocument();
  await expect.element(trigger).toMatchTextContent(/Rate/);
  await expect.element(echo(block, 'Measure')).toMatchTextContent(/^rate$/);
});

async function renderCombobox() {
  const { studio, block } = await renderSpecimen('Combobox');
  const input = block.getByRole('combobox', { name: 'Find a column', exact: true });
  const listbox = studio.getByRole('listbox');

  // A scroll closes the list. Let the browser dispatch the scroll event before typing.
  (await input.findElement()).scrollIntoView({ block: 'center' });
  await new Promise(requestAnimationFrame);
  return { block, input, listbox, studio };
}

test('Combobox filters the options as the user types', async () => {
  const { input, listbox } = await renderCombobox();
  await input.fill('re');

  await expect.element(listbox).toBeVisible();
  await expect.element(listbox.getByRole('option', { name: /^Region/ })).toBeVisible();
  await expect.element(listbox.getByRole('option', { name: /^Year/ })).not.toBeInTheDocument();
});

test('Combobox shows No matches when the query has no results', async () => {
  const { input, studio } = await renderCombobox();
  await input.fill('zzz');

  await expect.element(studio.getByText('No matches', { exact: true })).toBeVisible();
});

test('Combobox displays and reports the chosen option', async () => {
  const { block, input, listbox } = await renderCombobox();
  await input.fill('No');
  await listbox.getByRole('option', { name: /^Note/ }).click();

  await expect.element(input).toHaveValue('Note');
  await expect.element(echo(block, 'Found column')).toMatchTextContent(/^note$/);
});

async function renderMenu() {
  const { studio, block } = await renderSpecimen('Menu');
  const trigger = block.getByRole('button', {
    name: 'Unemployment rate, document menu',
    exact: true,
  });
  const menu = studio.getByRole('menu', { name: 'Unemployment rate', exact: true });
  return { block, menu, studio, trigger };
}

test('Menu moves focus with ArrowDown and runs the selected action on Enter', async () => {
  const { block, menu, studio, trigger } = await renderMenu();

  (await trigger.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(menu).toBeVisible();
  await expect
    .element(menu.getByRole('menuitem', { name: 'Duplicate', exact: true }))
    .toHaveFocus();
  await studio.userEvent.keyboard('{ArrowDown}');
  await expect.element(menu.getByRole('menuitem', { name: /^Download project/ })).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(menu).not.toBeInTheDocument();
  await expect.element(echo(block, 'Menu action')).toMatchTextContent(/^Download project$/);
});

test('Menu opens on click and exposes the danger action', async () => {
  const { menu, trigger } = await renderMenu();
  await trigger.click();

  await expect.element(menu).toBeVisible();
  await expect
    .element(menu.getByRole('menuitem', { name: 'Delete chart', exact: true }))
    .toBeVisible();
});

test('Menu closes and restores trigger focus on Escape', async () => {
  const { menu, studio, trigger } = await renderMenu();
  await trigger.click();
  await expect.element(menu).toBeVisible();

  await studio.userEvent.keyboard('{Escape}');
  await expect.element(menu).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
});

async function renderPopover(name: string) {
  const { studio, block } = await renderSpecimen('Popover');
  const trigger = block.getByRole('button', { name, exact: true });
  const panel = studio.getByRole('dialog', { name, exact: true });
  return { block, panel, studio, trigger };
}

test('Popover shows its content and restores trigger focus on Escape', async () => {
  const { panel, studio, trigger } = await renderPopover('About this chart');

  await trigger.click();
  await expect.element(panel).toBeVisible();
  await expect.element(panel).toMatchTextContent(/Bureau of Labor Statistics/);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(panel).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
});

test('Popover closes on an outside press', async () => {
  const { panel, studio, trigger } = await renderPopover('About this chart');
  await trigger.click();
  await expect.element(panel).toBeVisible();

  // Click the viewport corner outside the floating panel.
  const frame = window.frameElement?.getBoundingClientRect();
  await studio.userEvent.pointer({
    keys: '[MouseLeft]',
    coords: { x: (frame?.left ?? 0) + 2, y: (frame?.top ?? 0) + 2 },
  });
  await expect.element(panel).not.toBeInTheDocument();
});

test('Popover closes from an inside action and restores trigger focus', async () => {
  const { block, panel, trigger } = await renderPopover('Chart actions');
  const readout = echo(block, 'Chart actions');

  await trigger.click();
  await expect.element(panel).toBeVisible();
  await expect.element(readout).toMatchTextContent(/^open$/);
  await panel.getByRole('button', { name: 'Download project', exact: true }).click();
  await expect.element(panel).not.toBeInTheDocument();
  await expect.element(readout).toMatchTextContent(/^closed$/);
  await expect.element(trigger).toHaveFocus();
});

test('Popover reports Escape to its owner', async () => {
  const { block, panel, studio, trigger } = await renderPopover('Chart actions');
  const readout = echo(block, 'Chart actions');

  await trigger.click();
  await expect.element(panel).toBeVisible();
  await expect.element(readout).toMatchTextContent(/^open$/);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(panel).not.toBeInTheDocument();
  await expect.element(readout).toMatchTextContent(/^closed$/);
});

async function openDialog() {
  const { studio, block } = await renderSpecimen('Dialog');
  const opener = block.getByRole('button', { name: 'Import data', exact: true });
  const dialog = studio.getByRole('dialog', { name: 'Start with your data', exact: true });
  await opener.click();
  await expect.element(dialog).toBeVisible();
  return { block, dialog, opener, studio };
}

test('Dialog names the modal and keeps keyboard focus inside it', async () => {
  const { dialog, studio } = await openDialog();
  await expect
    .element(dialog.getByRole('heading', { name: 'Start with your data', exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: 'Close Start with your data', exact: true }))
    .toBeVisible();

  const focusInside = () => dialog.element().contains(document.activeElement);
  await expect.poll(focusInside).toBe(true);
  for (let i = 0; i < 6; i++) {
    await studio.userEvent.tab();
    expect(focusInside(), `Focus stays in the dialog after Tab ${i + 1}`).toBe(true);
  }
});

test('Dialog closes and restores opener focus on Escape', async () => {
  const { block, dialog, opener, studio } = await openDialog();
  const readout = echo(block, 'Dialog');

  await expect.element(readout).toMatchTextContent(/^open$/);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(opener).toHaveFocus();
  await expect.element(readout).toMatchTextContent(/^closed$/);
});
