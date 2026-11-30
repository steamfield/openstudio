import { expect, onTestFinished, test } from 'vitest';
import { cdp, server } from 'vitest/browser';
import { echo, renderSpecimen } from '../test/specimen';

test('Tooltip appears on keyboard focus', async () => {
  const { studio, block } = await renderSpecimen('Tooltip');
  const trigger = block.getByRole('button', { name: 'More actions', exact: true });

  (await trigger.findElement()).focus();
  await studio.userEvent.tab({ shift: true });
  await studio.userEvent.tab();
  await expect.element(trigger).toHaveFocus();
  await expect.element(studio.getByRole('tooltip')).toMatchTextContent(/^More actions$/);
});

test('Notice announces a warning as a status', async () => {
  const { block } = await renderSpecimen('Notice');
  await expect
    .element(block.getByRole('status').filter({ hasText: 'Rate is read as text' }))
    .toBeVisible();
});

test('Notice announces danger as an alert and offers its action', async () => {
  const { block } = await renderSpecimen('Notice');
  await expect
    .element(block.getByRole('alert').filter({ hasText: 'The chart could not be drawn' }))
    .toBeVisible();
  await expect
    .element(block.getByRole('button', { name: 'Undo last change', exact: true }))
    .toBeVisible();
});

test('Tile moves the pressed state to the chosen chart type', async () => {
  const { block } = await renderSpecimen('Tile');
  const column = block.getByRole('button', { name: 'Column', exact: true });
  const bar = block.getByRole('button', { name: 'Bar', exact: true });

  await expect.element(column).toHaveAttribute('aria-pressed', 'true');
  await expect.element(bar).toHaveAttribute('aria-pressed', 'false');
  await bar.click();
  await expect.element(bar).toHaveAttribute('aria-pressed', 'true');
  await expect.element(column).toHaveAttribute('aria-pressed', 'false');
  await expect.element(echo(block, 'Chart type')).toMatchTextContent(/^bar$/);
});

test('Tile describes why a chart type is disabled', async () => {
  const { block } = await renderSpecimen('Tile');
  const stacked = block.getByRole('button', { name: 'Stacked column', exact: true });

  await expect.element(stacked).toBeDisabled();
  await expect.element(stacked).toHaveAccessibleDescription('Needs two value columns');
});

test('Dropzone reports the chosen file and replaces it with the dropped file', async () => {
  const { block } = await renderSpecimen('Dropzone');
  const filename = echo(block, 'File');
  const browser = cdp();
  let inputId: number | undefined;
  browser.on('Page.fileChooserOpened', ({ backendNodeId }) => {
    inputId = backendNodeId;
  });
  await browser.send('Page.enable');
  await browser.send('Page.setInterceptFileChooserDialog', { enabled: true });
  onTestFinished(async () => {
    await browser.send('Page.setInterceptFileChooserDialog', { enabled: false });
  });

  await block.getByRole('button', { name: 'Choose a file', exact: true }).click();
  await expect.poll(() => inputId, { message: 'The native file chooser opened' }).toBeDefined();
  await browser.send('DOM.setFileInputFiles', {
    backendNodeId: inputId,
    files: [`${server.config.root}/../../packages/core/test/fixtures/v1/line.studio.json`],
  });
  await expect.element(filename).toHaveTextContent('line.studio.json');

  const transfer = new DataTransfer();
  transfer.items.add(new File(['year,rate\n2021,5.3'], 'dropped.csv', { type: 'text/csv' }));
  const target = await block
    .getByText('Paste a table or drop a file', { exact: true })
    .findElement();

  for (const type of ['dragenter', 'dragover', 'drop']) {
    target.dispatchEvent(
      new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }),
    );
  }
  await expect.element(filename).toHaveTextContent('dropped.csv');
});

test('CodeBlock confirms Copy and puts the exact multiline code on the clipboard', async () => {
  const { studio, block } = await renderSpecimen('CodeBlock');
  const browser = cdp();
  const {
    targetInfo: { browserContextId },
  } = await browser.send('Target.getTargetInfo');
  await browser.send('Browser.grantPermissions', {
    browserContextId,
    origin: location.origin,
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  });
  onTestFinished(async () => {
    await browser.send('Browser.resetPermissions', { browserContextId });
  });

  const notes = studio.getByRole('textbox', { name: 'Notes', exact: true });
  await notes.click();
  await navigator.clipboard.writeText(crypto.randomUUID());
  await navigator.clipboard.writeText('');

  await block.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect.element(block.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();

  await notes.click();
  await studio.userEvent.keyboard('{ControlOrMeta>}v{/ControlOrMeta}');
  await expect
    .element(notes)
    .toHaveValue(
      '<div data-openstudio="https://example.org/unemployment-rate/"></div>\n' +
        '<script async src="https://example.org/unemployment-rate/embed.js"></script>',
    );
});
