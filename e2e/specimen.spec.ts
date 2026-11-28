import { expect, type Locator, type Page, test } from '@playwright/test';

/** One component's block on the specimen page. */
function region(page: Page, name: string) {
  return page.getByRole('region', { name, exact: true });
}

/** The readout that echoes a control's current value. */
function echo(scope: Page | Locator, name: string) {
  return scope.getByRole('status', { name: `${name} value`, exact: true });
}

/** Most cases are keyboard and pointer behavior checked once, on desktop Chromium. */
function desktopOnly() {
  test.skip(test.info().project.name !== 'studio-desktop', 'Runs on studio-desktop');
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/specimen');
  await expect(page.getByRole('heading', { name: 'Primitives', level: 1 })).toBeVisible();
});

test('Button: variants are reachable, press fires on click, Enter and Space, disabled does not fire, icon has its label', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Button');
  for (const name of ['Publish', 'Export', 'Replay', 'Write a custom format', 'Delete chart'])
    await expect(block.getByRole('button', { name, exact: true })).toBeVisible();
  await expect(block.getByRole('link', { name: 'Open library', exact: true })).toBeVisible();

  const publish = block.getByRole('button', { name: 'Publish', exact: true });
  await publish.click();
  await expect(echo(block, 'Last press')).toHaveText('Publish 1');
  await publish.press('Enter');
  await expect(echo(block, 'Last press')).toHaveText('Publish 2');
  await publish.press('Space');
  await expect(echo(block, 'Last press')).toHaveText('Publish 3');

  const disabled = block.getByRole('button', { name: 'Delete chart', exact: true });
  await expect(disabled).toBeDisabled();
  await disabled.click({ force: true });
  await expect(echo(block, 'Last press')).toHaveText('Publish 3');

  const undo = block.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toHaveAccessibleName('Undo');
  await undo.click();
  await expect(echo(block, 'Last press')).toHaveText('Undo 1');
});

test('Segmented: arrow keys move the selection and exactly one segment is selected', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Segmented');
  const group = block.getByRole('radiogroup', { name: 'Preview width', exact: true });
  await expect(group.getByRole('radio', { checked: true })).toHaveCount(1);
  await expect(group.getByRole('radio', { name: 'Desktop', exact: true })).toBeChecked();

  await group.getByRole('radio', { name: 'Desktop', exact: true }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(group.getByRole('radio', { name: 'Tablet', exact: true })).toBeChecked();
  await expect(group.getByRole('radio', { checked: true })).toHaveCount(1);
  await expect(echo(block, 'Preview width')).toHaveText('tablet');

  await page.keyboard.press('ArrowLeft');
  await expect(group.getByRole('radio', { name: 'Phone', exact: true })).toBeChecked();
  await expect(group.getByRole('radio', { checked: true })).toHaveCount(1);
  await expect(echo(block, 'Preview width')).toHaveText('phone');
});

test('Tabs: click and arrow keys change the tab and panel; other panels stay mounted but hidden', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Tabs');
  const list = block.getByRole('tablist', { name: 'Visualize', exact: true });
  const panel = (name: string) =>
    block.getByRole('tabpanel', { name, exact: true, includeHidden: true });
  await expect(list.getByRole('tab', { name: 'Refine', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel('Refine')).toBeVisible();

  await list.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await expect(list.getByRole('tab', { name: 'Annotate', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel('Annotate')).toBeVisible();
  await expect(panel('Annotate')).toContainText('The Annotate panel.');
  await expect(echo(block, 'Visualize tab')).toHaveText('annotate');

  await page.keyboard.press('ArrowRight');
  await expect(list.getByRole('tab', { name: 'Layout', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel('Layout')).toBeVisible();
  await expect(echo(block, 'Visualize tab')).toHaveText('layout');

  for (const name of ['Chart type', 'Refine', 'Annotate']) {
    await expect(panel(name)).toHaveCount(1);
    await expect(panel(name)).toBeHidden();
  }
});

test('Section: the head toggles aria-expanded, hides the body when collapsed, and Enter toggles it', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Section');
  const head = block.getByRole('button', { name: 'Vertical axis', exact: true });
  const body = block.getByText('Range, ticks and number format.');
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await expect(body).toBeVisible();

  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'false');
  await expect(body).toBeHidden();

  await head.press('Enter');
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await expect(body).toBeVisible();

  const collapsed = block.getByRole('button', { name: /^Sorting/ });
  await expect(collapsed).toHaveAttribute('aria-expanded', 'false');
  await expect(collapsed).toContainText('Data order');
});

test('Field: the label names the control, help describes it, and an error is announced and invalid', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Field');
  const headline = block.getByRole('textbox', { name: 'Headline', exact: true });
  await expect(headline).toBeVisible();
  await expect(headline).toHaveAccessibleDescription('Shown above the chart.');
  await expect(headline).not.toHaveAttribute('aria-invalid', 'true');

  const format = block.getByRole('textbox', { name: 'Number format', exact: true });
  await expect(format).toHaveAttribute('aria-invalid', 'true');
  await expect(format).toHaveAccessibleDescription(/Use one percent sign/);
  await expect(block.getByRole('alert')).toHaveText('Use one percent sign, as in 0.0%.');

  await format.fill('0.0%');
  await expect(format).not.toHaveAttribute('aria-invalid', 'true');
  await expect(block.getByRole('alert')).toHaveCount(0);
});

test('TextField: typing updates the echoed value', async ({ page }) => {
  desktopOnly();
  const block = region(page, 'TextField');
  const field = block.getByRole('textbox', { name: 'Title', exact: true });
  await expect(field).toHaveAttribute('placeholder', 'Name the chart');
  await field.fill('Unemployment rate');
  await expect(echo(block, 'Title')).toHaveText('Unemployment rate');
  await expect(block.getByRole('textbox', { name: 'Chart id', exact: true })).toBeDisabled();
});

test('TextArea: typing updates the echoed value', async ({ page }) => {
  desktopOnly();
  const block = region(page, 'TextArea');
  const field = block.getByRole('textbox', { name: 'Notes', exact: true });
  await field.fill('First line\nSecond line');
  await expect(echo(block, 'Notes')).toHaveText('First line\nSecond line');
});

test('NumberField: blur commits a number, a non-number reverts, the unit is not in the value, clearing depends on required', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'NumberField');
  const maximum = block.getByRole('textbox', { name: 'Range maximum', exact: true });
  await expect(maximum).toHaveValue('9');
  await expect(block.getByText('%', { exact: true })).toBeVisible();

  await maximum.fill('12');
  await maximum.press('Tab');
  await expect(echo(block, 'Range maximum')).toHaveText('12');
  await expect(maximum).toHaveValue('12');

  await maximum.fill('abc');
  await maximum.press('Tab');
  await expect(maximum).toHaveValue('12');
  await expect(echo(block, 'Range maximum')).toHaveText('12');

  await maximum.fill('');
  await maximum.press('Tab');
  await expect(echo(block, 'Range maximum')).toHaveText('empty');
  await expect(maximum).toHaveValue('');

  const ticks = block.getByRole('textbox', { name: 'Tick count', exact: true });
  await ticks.fill('');
  await ticks.press('Tab');
  await expect(ticks).toHaveValue('3');
  await expect(echo(block, 'Tick count')).toHaveText('3');
});

test('Checkbox: Space toggles and the echoed state changes', async ({ page }) => {
  desktopOnly();
  const block = region(page, 'Checkbox');
  const box = block.getByRole('checkbox', { name: 'Thousands separator', exact: true });
  await expect(box).not.toBeChecked();
  await box.focus();
  await page.keyboard.press('Space');
  await expect(box).toBeChecked();
  await expect(echo(block, 'Thousands separator')).toHaveText('on');
  await page.keyboard.press('Space');
  await expect(echo(block, 'Thousands separator')).toHaveText('off');
  await expect(block.getByRole('checkbox', { name: 'Allow sorting', exact: true })).toBeDisabled();
});

test('Switch: Space toggles and the echoed state changes', async ({ page }) => {
  desktopOnly();
  const block = region(page, 'Switch');
  const control = block.getByRole('switch', { name: 'Show value labels', exact: true });
  await expect(control).toBeChecked();
  await control.focus();
  await page.keyboard.press('Space');
  await expect(control).not.toBeChecked();
  await expect(echo(block, 'Show value labels')).toHaveText('off');
});

test('RadioGroup: Space chooses a radio and the echoed state changes', async ({ page }) => {
  desktopOnly();
  const block = region(page, 'RadioGroup');
  const group = block.getByRole('radiogroup', { name: 'Import action', exact: true });
  const replace = group.getByRole('radio', { name: 'Replace data and keep this design' });
  await expect(group.getByRole('radio', { name: 'Start a new document' })).toBeChecked();
  await replace.focus();
  await page.keyboard.press('Space');
  await expect(replace).toBeChecked();
  await expect(echo(block, 'Import action')).toHaveText('replace');
});

test('Slider: arrow keys change the value and the number follows; typing a number moves the slider', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Slider');
  const slider = block.getByRole('slider', { name: 'Bar spacing', exact: true });
  const number = block.getByRole('textbox', { name: 'Bar spacing value', exact: true });
  await expect(slider).toHaveValue('56');
  await expect(number).toHaveValue('56');

  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveValue('57');
  await expect(number).toHaveValue('57');
  await expect(echo(block, 'Bar spacing')).toHaveText('57');

  await number.fill('30');
  await number.press('Enter');
  await expect(slider).toHaveValue('30');
  await expect(echo(block, 'Bar spacing')).toHaveText('30');
});

test('ColorField: opens a picker, Escape closes it and returns focus, hex input normalizes or reverts', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'ColorField');
  const swatch = block.getByRole('button', { name: 'Bar color, #8a8f98', exact: true });
  await swatch.click();
  const picker = page.getByRole('dialog', { name: 'Bar color', exact: true });
  await expect(picker).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(swatch).toBeFocused();

  const hex = block.getByRole('textbox', { name: 'Bar color', exact: true });
  await hex.fill('#ABC');
  await hex.press('Enter');
  await expect(echo(block, 'Bar color')).toHaveText('#aabbcc');
  await expect(hex).toHaveValue('#aabbcc');

  await hex.fill('#D9622B');
  await hex.press('Tab');
  await expect(echo(block, 'Bar color')).toHaveText('#d9622b');
  await expect(block.getByRole('button', { name: 'Bar color, #d9622b', exact: true })).toBeVisible();

  await hex.fill('not a color');
  await hex.press('Tab');
  await expect(hex).toHaveValue('#d9622b');
  await expect(echo(block, 'Bar color')).toHaveText('#d9622b');
});

test('Select: chooses an option by keyboard type-ahead or by tap, shows it, and returns focus', async ({
  page,
}, info) => {
  test.skip(
    !['studio-desktop', 'studio-phone', 'studio-webkit'].includes(info.project.name),
    'Runs on desktop, phone and WebKit',
  );
  const block = region(page, 'Select');
  const trigger = block.getByRole('button', { name: /Measure/ });
  await expect(trigger).toContainText('Choose a field');
  const listbox = page.getByRole('listbox');

  if (info.project.use.hasTouch) {
    await trigger.tap();
    await expect(listbox).toBeVisible();
    await expect(listbox.getByRole('option', { name: /Custom order/ })).toBeDisabled();
    await listbox.getByRole('option', { name: /^Rate/ }).tap();
    await expect(listbox).toBeHidden();
    await expect(trigger).toContainText('Rate');
    await expect(echo(block, 'Measure')).toHaveText('rate');
    return;
  }

  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(listbox).toBeVisible();
  await page.keyboard.type('no');
  await expect(listbox.getByRole('option', { name: /^Note/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(listbox).toBeHidden();
  await expect(trigger).toContainText('Note');
  await expect(trigger).toBeFocused();
  await expect(echo(block, 'Measure')).toHaveText('note');
});

test('Combobox: typing filters, no match shows "No matches", and choosing sets the value', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Combobox');
  const input = block.getByRole('combobox', { name: 'Find a column', exact: true });
  const listbox = page.getByRole('listbox');

  // A page scroll closes the open list, so bring the field into view before
  // typing and wait one frame, when the browser dispatches the scroll event.
  await input.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  await input.fill('re');
  await expect(listbox).toBeVisible();
  await expect(listbox.getByRole('option', { name: /^Region/ })).toBeVisible();
  await expect(listbox.getByRole('option', { name: /^Year/ })).toHaveCount(0);

  await input.fill('zzz');
  await expect(page.getByText('No matches', { exact: true })).toBeVisible();

  await input.fill('No');
  await listbox.getByRole('option', { name: /^Note/ }).click();
  await expect(input).toHaveValue('Note');
  await expect(echo(block, 'Found column')).toHaveText('note');
});

test('Menu: opens, arrow keys move, Enter fires the action, Escape closes, the danger item is reachable', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Menu');
  const trigger = block.getByRole('button', {
    name: 'Unemployment rate, document menu',
    exact: true,
  });
  const menu = page.getByRole('menu', { name: 'Unemployment rate', exact: true });

  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Duplicate', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: /^Download project/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect(echo(block, 'Menu action')).toHaveText('Download project');

  await trigger.click();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Delete chart', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('Popover: opens from its trigger, Escape and an outside press close it', async ({ page }) => {
  desktopOnly();
  const block = region(page, 'Popover');
  const trigger = block.getByRole('button', { name: 'About this chart', exact: true });
  const panel = page.getByRole('dialog', { name: 'About this chart', exact: true });

  await trigger.click();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Bureau of Labor Statistics');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(panel).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(panel).toBeHidden();
});

test('Popover: a controlled popover closes from inside and reports Escape to its owner', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Popover');
  const trigger = block.getByRole('button', { name: 'Chart actions', exact: true });
  const panel = page.getByRole('dialog', { name: 'Chart actions', exact: true });

  await trigger.click();
  await expect(panel).toBeVisible();
  await expect(echo(block, 'Chart actions')).toHaveText('open');
  await panel.getByRole('button', { name: 'Download project', exact: true }).click();
  await expect(panel).toBeHidden();
  await expect(echo(block, 'Chart actions')).toHaveText('closed');
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(echo(block, 'Chart actions')).toHaveText('open');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(echo(block, 'Chart actions')).toHaveText('closed');
});

test('Dialog: opens with focus inside, traps Tab, Escape closes and returns focus, the title names it', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Dialog');
  const opener = block.getByRole('button', { name: 'Import data', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Start with your data', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Start with your data' })).toBeVisible();
  await expect(echo(block, 'Dialog')).toHaveText('open');

  const focusInside = () =>
    dialog.evaluate((element) => element.contains(document.activeElement));
  await expect.poll(focusInside).toBe(true);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await focusInside()).toBe(true);
  }
  await expect(
    dialog.getByRole('button', { name: 'Close Start with your data', exact: true }),
  ).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(echo(block, 'Dialog')).toHaveText('closed');
});

test('Tooltip: appears on keyboard focus of its trigger', async ({ page }) => {
  desktopOnly();
  const block = region(page, 'Tooltip');
  const trigger = block.getByRole('button', { name: 'More actions', exact: true });
  await trigger.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(trigger).toBeFocused();
  await expect(page.getByRole('tooltip')).toHaveText('More actions');
});

test('Notice: a warning notice is a status with its title; a danger notice is an alert', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Notice');
  await expect(block.getByRole('status').filter({ hasText: 'Rate is read as text' })).toBeVisible();
  await expect(
    block.getByRole('alert').filter({ hasText: 'The chart could not be drawn' }),
  ).toBeVisible();
  await expect(block.getByRole('button', { name: 'Undo last change', exact: true })).toBeVisible();
});

test('Tile: the selected tile is pressed; a disabled tile gives its reason as its description', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Tile');
  const column = block.getByRole('button', { name: /^Column/ });
  const bar = block.getByRole('button', { name: /^Bar/ });
  await expect(column).toHaveAttribute('aria-pressed', 'true');
  await expect(bar).toHaveAttribute('aria-pressed', 'false');

  await bar.click();
  await expect(bar).toHaveAttribute('aria-pressed', 'true');
  await expect(column).toHaveAttribute('aria-pressed', 'false');
  await expect(echo(block, 'Chart type')).toHaveText('bar');

  const stacked = block.getByRole('button', { name: /^Stacked column/ });
  await expect(stacked).toBeDisabled();
  await expect(stacked).toHaveAccessibleDescription('Needs two value columns');
});

test('Dropzone: the button opens the file chooser, and a dropped file reports its name', async ({
  page,
}) => {
  desktopOnly();
  const block = region(page, 'Dropzone');
  const chooser = page.waitForEvent('filechooser');
  await block.getByRole('button', { name: 'Choose a file', exact: true }).click();
  await (await chooser).setFiles({
    name: 'rates.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('year,rate\n2020,8.1'),
  });
  await expect(echo(block, 'File')).toHaveText('rates.csv');

  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['year,rate\n2021,5.3'], 'dropped.csv', { type: 'text/csv' }));
    return data;
  });
  const target = block.getByText('Paste a table or drop a file');
  for (const type of ['dragenter', 'dragover', 'drop'])
    await target.dispatchEvent(type, { dataTransfer: transfer });
  await expect(echo(block, 'File')).toHaveText('dropped.csv');
});

test('CodeBlock: Copy writes the code with its line breaks and the button confirms', async ({
  page,
  context,
}) => {
  desktopOnly();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const block = region(page, 'CodeBlock');
  await block.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(block.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(
    '<div data-openstudio="https://example.org/unemployment-rate/"></div>\n' +
      '<script async src="https://example.org/unemployment-rate/embed.js"></script>',
  );
});

test('Page: at 320px wide the specimen has no horizontal overflow', async ({ page }) => {
  desktopOnly();
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('./#/specimen');
  await expect(page.getByRole('heading', { name: 'Primitives', level: 1 })).toBeVisible();
  await expect(region(page, 'CodeBlock').getByRole('button', { name: 'Copy' })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test('Page: on studio-phone every press target is at least 44px tall', async ({ page }, info) => {
  test.skip(info.project.name !== 'studio-phone', 'Runs on studio-phone');
  await expect(region(page, 'CodeBlock').getByRole('button', { name: 'Copy' })).toBeVisible();
  const targets: { name: string; target: Locator }[] = [];
  for (const role of ['button', 'link', 'textbox', 'combobox', 'tab'] as const)
    for (const control of await page.getByRole(role).filter({ visible: true }).all()) {
      // A control inside React Aria's VisuallyHidden (DropZone's keyboard button) is clipped
      // to nothing, so no pointer can press it; the element around it takes the press.
      const clipped = await control.evaluate((el) => {
        for (let node: Element | null = el; node; node = node.parentElement)
          if (getComputedStyle(node).clipPath === 'inset(50%)') return true;
        return false;
      });
      if (clipped) continue;
      targets.push({ name: `${role} ${await control.getAttribute('aria-label')}`, target: control });
    }
  // A checkbox, switch or radio is pressed through the label row that wraps its box.
  for (const role of ['checkbox', 'switch', 'radio'] as const)
    for (const control of await page.getByRole(role).all())
      targets.push({
        name: `${role} ${await control.evaluate((el) => el.closest('label')?.textContent)}`,
        target: control.locator('xpath=ancestor::label[1]'),
      });
  expect(targets.length).toBeGreaterThan(20);

  const short: string[] = [];
  for (const { name, target } of targets) {
    const box = await target.boundingBox();
    if (!box || box.height < 44) short.push(`${name}: ${box?.height ?? 'no box'}`);
  }
  expect(short).toEqual([]);
});
