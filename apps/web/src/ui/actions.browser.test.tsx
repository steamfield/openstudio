import { expect, test } from 'vitest';
import { echo, renderSpecimen } from '../test/specimen';

test('Button shows the word buttons and the library link', async () => {
  const { block } = await renderSpecimen('Button');
  for (const name of ['Publish', 'Export', 'Replay', 'Write a custom format', 'Delete chart']) {
    await expect.element(block.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await expect
    .element(block.getByRole('link', { name: 'Open library', exact: true }))
    .toBeVisible();
});

test('Button counts a click, Enter and Space as one press each', async () => {
  const { studio, block } = await renderSpecimen('Button');
  const publish = block.getByRole('button', { name: 'Publish', exact: true });
  const lastPress = echo(block, 'Last press');

  await publish.click();
  await expect.element(lastPress).toMatchTextContent(/^Publish 1$/);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(lastPress).toMatchTextContent(/^Publish 2$/);
  await studio.userEvent.keyboard(' ');
  await expect.element(lastPress).toMatchTextContent(/^Publish 3$/);
});

test('Button ignores a click while disabled', async () => {
  const { block } = await renderSpecimen('Button');
  const disabled = block.getByRole('button', { name: 'Delete chart', exact: true });

  await expect.element(disabled).toBeDisabled();
  await disabled.click({ force: true });
  await expect.element(echo(block, 'Last press')).toMatchTextContent(/^none$/);
});

test('Button names the icon-only Undo action and runs it on click', async () => {
  const { block } = await renderSpecimen('Button');
  const undo = block.getByRole('button', { name: 'Undo', exact: true });

  await expect.element(undo).toHaveAccessibleName('Undo');
  await undo.click();
  await expect.element(echo(block, 'Last press')).toMatchTextContent(/^Undo 1$/);
});

test('Segmented moves its single selection with the arrow keys', async () => {
  const { studio, block } = await renderSpecimen('Segmented');
  const group = block.getByRole('radiogroup', { name: 'Preview width', exact: true });
  const selected = group.getByRole('radio', { checked: true });
  const desktop = group.getByRole('radio', { name: 'Desktop', exact: true });

  await expect.element(selected).toHaveLength(1);
  await expect.element(desktop).toBeChecked();
  (await desktop.findElement()).focus();

  for (const [name, value] of [
    ['Tablet', 'tablet'],
    ['Phone', 'phone'],
  ]) {
    await studio.userEvent.keyboard('{ArrowLeft}');
    await expect.element(group.getByRole('radio', { name, exact: true })).toBeChecked();
    await expect.element(selected).toHaveLength(1);
    await expect.element(echo(block, 'Preview width')).toMatchTextContent(new RegExp(`^${value}$`));
  }
});

test('Tabs selects and shows the panel for the clicked tab', async () => {
  const { block } = await renderSpecimen('Tabs');
  const tabs = block.getByRole('tablist', { name: 'Visualize', exact: true });
  await expect
    .element(tabs.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(block.getByRole('tabpanel', { name: 'Refine', exact: true })).toBeVisible();

  const annotate = tabs.getByRole('tab', { name: 'Annotate', exact: true });
  await annotate.click();
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  const panel = block.getByRole('tabpanel', { name: 'Annotate', exact: true });
  await expect.element(panel).toBeVisible();
  await expect.element(panel).toMatchTextContent(/^The Annotate panel\.$/);
  await expect.element(echo(block, 'Visualize tab')).toMatchTextContent(/^annotate$/);
});

test('Tabs shows the next panel and hides the previous one on ArrowRight', async () => {
  const { studio, block } = await renderSpecimen('Tabs');
  const tabs = block.getByRole('tablist', { name: 'Visualize', exact: true });
  const previous = block.getByRole('tabpanel', {
    name: 'Annotate',
    exact: true,
    includeHidden: true,
  });
  await tabs.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await expect.element(previous).toBeVisible();

  await studio.userEvent.keyboard('{ArrowRight}');
  await expect
    .element(tabs.getByRole('tab', { name: 'Layout', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(block.getByRole('tabpanel', { name: 'Layout', exact: true })).toBeVisible();
  await expect.element(echo(block, 'Visualize tab')).toMatchTextContent(/^layout$/);
  await expect.element(previous).toHaveLength(1);
  await expect.element(previous).not.toBeVisible();
});

test('Tabs keeps each inactive panel mounted and hidden', async () => {
  const { block } = await renderSpecimen('Tabs');
  await block.getByRole('tab', { name: 'Layout', exact: true }).click();

  for (const name of ['Chart type', 'Refine', 'Annotate']) {
    const panel = block.getByRole('tabpanel', { name, exact: true, includeHidden: true });
    await expect.element(panel).toHaveLength(1);
    await expect.element(panel).not.toBeVisible();
  }
});

test('Section collapses on click and expands on Enter', async () => {
  const { studio, block } = await renderSpecimen('Section');
  const head = block.getByRole('button', { name: 'Vertical axis', exact: true });
  const body = block.getByText('Range, ticks and number format.', { exact: true });

  await expect.element(head).toHaveAttribute('aria-expanded', 'true');
  await expect.element(body).toBeVisible();
  await head.click();
  await expect.element(head).toHaveAttribute('aria-expanded', 'false');
  await expect.element(body).not.toBeVisible();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(head).toHaveAttribute('aria-expanded', 'true');
  await expect.element(body).toBeVisible();
});

test('Section shows its summary when initially collapsed', async () => {
  const { block } = await renderSpecimen('Section');
  const head = block.getByRole('button', { name: /^Sorting/ });

  await expect.element(head).toHaveAttribute('aria-expanded', 'false');
  await expect.element(head).toMatchTextContent(/Data order/);
});

test('Field describes a valid textbox with its help text', async () => {
  const { block } = await renderSpecimen('Field');
  const headline = block.getByRole('textbox', { name: 'Headline', exact: true });

  await expect.element(headline).toBeVisible();
  await expect.element(headline).toHaveAccessibleDescription('Shown above the chart.');
  await expect.element(headline).not.toHaveAttribute('aria-invalid', 'true');
});

test('Field announces an error until the textbox is corrected', async () => {
  const { block } = await renderSpecimen('Field');
  const format = block.getByRole('textbox', { name: 'Number format', exact: true });
  const alert = block.getByRole('alert');

  await expect.element(format).toHaveAttribute('aria-invalid', 'true');
  await expect.element(format).toHaveAccessibleDescription('Use one percent sign, as in 0.0%.');
  await expect.element(alert).toMatchTextContent(/^Use one percent sign, as in 0\.0%\.$/);

  await format.fill('0.0%');
  await expect.element(format).not.toHaveAttribute('aria-invalid', 'true');
  await expect.element(alert).not.toBeInTheDocument();
});

test('Disclosure shows its detail only while expanded', async () => {
  const { block } = await renderSpecimen('Disclosure');
  const details = block.getByRole('button', { name: 'Details', exact: true });
  const detail = block.getByText('“transforms[0].filter” has 2 tests (gt, lt).');

  await expect.element(details).toHaveAttribute('aria-expanded', 'false');
  await expect.element(detail).not.toBeVisible();
  await details.click();
  await expect.element(details).toHaveAttribute('aria-expanded', 'true');
  await expect.element(detail).toBeVisible();
});

test('Splitter steps with the arrow keys, stops at its limits and resets on double-click', async () => {
  const { studio, block } = await renderSpecimen('Splitter');
  const splitter = block.getByRole('separator', { name: 'Resize panel', exact: true });
  const width = echo(block, 'Panel width');

  // A press starts a drag and keeps focus where it was, so keyboard use starts from Tab focus.
  await splitter.element().focus();
  await studio.userEvent.keyboard('{ArrowRight}');
  await expect.element(width).toMatchTextContent(/^176$/);
  await studio.userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}');
  await expect.element(width).toMatchTextContent(/^120$/);
  await studio.userEvent.keyboard('{End}');
  await expect.element(width).toMatchTextContent(/^240$/);
  await expect.element(splitter).toHaveAttribute('aria-valuenow', '240');
  await splitter.dblClick();
  await expect.element(width).toMatchTextContent(/^160$/);
});
