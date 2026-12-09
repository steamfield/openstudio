import { expect, onTestFinished, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { echo, renderSpecimen } from '../test/specimen';
import { Button, Checkbox, Dropzone } from './index';

test('TextField shows a placeholder for the title', async () => {
  const { block } = await renderSpecimen('TextField');
  await expect
    .element(block.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveAttribute('placeholder', 'Name the chart');
});

test('TextField reports typed text', async () => {
  const { block } = await renderSpecimen('TextField');
  await block.getByRole('textbox', { name: 'Title', exact: true }).fill('Unemployment rate');
  await expect.element(echo(block, 'Title')).toMatchTextContent(/^Unemployment rate$/);
});

test('TextField exposes a disabled textbox', async () => {
  const { block } = await renderSpecimen('TextField');
  await expect
    .element(block.getByRole('textbox', { name: 'Chart id', exact: true }))
    .toBeDisabled();
});

test('TextArea reports typed text across multiple lines', async () => {
  const { block } = await renderSpecimen('TextArea');
  const notes = 'First line\nSecond line';
  await block.getByRole('textbox', { name: 'Notes', exact: true }).fill(notes);

  const readout = echo(block, 'Notes');
  await expect.element(readout).toBeVisible();
  expect((await readout.findElement()).textContent).toBe(notes);
});

test('NumberField shows its unit outside the input value', async () => {
  const { block } = await renderSpecimen('NumberField');
  await expect
    .element(block.getByRole('textbox', { name: 'Range maximum', exact: true }))
    .toHaveValue('9');
  await expect.element(block.getByText('%', { exact: true })).toBeVisible();
});

test('NumberField commits a number on blur', async () => {
  const { studio, block } = await renderSpecimen('NumberField');
  const maximum = block.getByRole('textbox', { name: 'Range maximum', exact: true });

  await maximum.fill('12');
  await expect.element(echo(block, 'Range maximum')).toMatchTextContent(/^9$/);
  await studio.userEvent.tab();
  await expect.element(echo(block, 'Range maximum')).toMatchTextContent(/^12$/);
  await expect.element(maximum).toHaveValue('12');
});

test('NumberField restores the last committed number after invalid text', async () => {
  const { studio, block } = await renderSpecimen('NumberField');
  const maximum = block.getByRole('textbox', { name: 'Range maximum', exact: true });
  const readout = echo(block, 'Range maximum');

  await maximum.fill('12');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(readout).toMatchTextContent(/^12$/);

  for (const invalid of ['abc', '-']) {
    await maximum.fill(invalid);
    await studio.userEvent.tab();
    await expect.element(maximum).toHaveValue('12');
    await expect.element(readout).toMatchTextContent(/^12$/);
  }
});

test('NumberField commits an empty optional value on blur', async () => {
  const { studio, block } = await renderSpecimen('NumberField');
  const maximum = block.getByRole('textbox', { name: 'Range maximum', exact: true });

  await maximum.fill('');
  await studio.userEvent.tab();
  await expect.element(echo(block, 'Range maximum')).toMatchTextContent(/^empty$/);
  await expect.element(maximum).toHaveValue('');
});

test('NumberField restores the required value when cleared', async () => {
  const { studio, block } = await renderSpecimen('NumberField');
  const ticks = block.getByRole('textbox', { name: 'Tick count', exact: true });

  await ticks.fill('');
  await studio.userEvent.tab();
  await expect.element(ticks).toHaveValue('3');
  await expect.element(echo(block, 'Tick count')).toMatchTextContent(/^3$/);
});

test('Checkbox toggles both ways on Space', async () => {
  const { studio, block } = await renderSpecimen('Checkbox');
  const box = block.getByRole('checkbox', { name: 'Thousands separator', exact: true });
  const readout = echo(block, 'Thousands separator');

  await expect.element(box).not.toBeChecked();
  (await box.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(box).toBeChecked();
  await expect.element(readout).toMatchTextContent(/^on$/);
  await studio.userEvent.keyboard(' ');
  await expect.element(box).not.toBeChecked();
  await expect.element(readout).toMatchTextContent(/^off$/);
});

test('Checkbox exposes a disabled choice', async () => {
  const { block } = await renderSpecimen('Checkbox');
  await expect
    .element(block.getByRole('checkbox', { name: 'Allow sorting', exact: true }))
    .toBeDisabled();
});

test('Switch toggles on Space and reports the new value', async () => {
  const { studio, block } = await renderSpecimen('Switch');
  const control = block.getByRole('switch', { name: 'Show value labels', exact: true });

  await expect.element(control).toBeChecked();
  (await control.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(control).not.toBeChecked();
  await expect.element(echo(block, 'Show value labels')).toMatchTextContent(/^off$/);
});

test('RadioGroup selects the focused choice on Space', async () => {
  const { studio, block } = await renderSpecimen('RadioGroup');
  const group = block.getByRole('radiogroup', { name: 'Import action', exact: true });
  const replace = group.getByRole('radio', {
    name: 'Replace data and keep this design',
    exact: true,
  });

  await expect
    .element(group.getByRole('radio', { name: 'Start a new document', exact: true }))
    .toBeChecked();
  (await replace.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(replace).toBeChecked();
  await expect.element(echo(block, 'Import action')).toMatchTextContent(/^replace$/);
});

test('Slider updates its number when adjusted with the arrow keys', async () => {
  const { studio, block } = await renderSpecimen('Slider');
  const slider = block.getByRole('slider', { name: 'Bar spacing', exact: true });
  const number = block.getByRole('textbox', { name: 'Bar spacing value', exact: true });

  await expect.element(slider).toHaveValue('56');
  await expect.element(number).toHaveValue('56');
  (await slider.findElement()).focus();
  await studio.userEvent.keyboard('{ArrowRight}');
  await expect.element(slider).toHaveValue('57');
  await expect.element(number).toHaveValue('57');
  await expect.element(echo(block, 'Bar spacing')).toMatchTextContent(/^57$/);
});

test('Slider moves when a new number is committed with Enter', async () => {
  const { studio, block } = await renderSpecimen('Slider');
  const number = block.getByRole('textbox', { name: 'Bar spacing value', exact: true });
  await number.fill('30');
  await studio.userEvent.keyboard('{Enter}');

  await expect
    .element(block.getByRole('slider', { name: 'Bar spacing', exact: true }))
    .toHaveValue('30');
  await expect.element(echo(block, 'Bar spacing')).toMatchTextContent(/^30$/);
});

const initialColor = '#8a8f98';

test('ColorField opens the picker and restores swatch focus on Escape', async () => {
  const { studio, block } = await renderSpecimen('ColorField');
  const swatch = block.getByRole('button', { name: `Bar color, ${initialColor}`, exact: true });
  const picker = studio.getByRole('dialog', { name: 'Bar color', exact: true });

  await swatch.click();
  await expect.element(picker).toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(picker).not.toBeInTheDocument();
  await expect.element(swatch).toHaveFocus();
});

test('ColorField expands and lowercases short hex on Enter', async () => {
  const { studio, block } = await renderSpecimen('ColorField');
  const hex = block.getByRole('textbox', { name: 'Bar color', exact: true });

  await hex.fill('#ABC');
  await studio.userEvent.keyboard('{Enter}');
  const normalized = '#aabbcc';
  await expect.element(echo(block, 'Bar color')).toHaveTextContent(normalized);
  await expect.element(hex).toHaveValue(normalized);
});

test('ColorField updates the swatch with normalized hex on blur', async () => {
  const { studio, block } = await renderSpecimen('ColorField');
  const hex = block.getByRole('textbox', { name: 'Bar color', exact: true });

  const normalized = '#d9622b';
  await hex.fill(normalized.toUpperCase());
  await studio.userEvent.tab();
  await expect.element(echo(block, 'Bar color')).toHaveTextContent(normalized);
  await expect
    .element(block.getByRole('button', { name: `Bar color, ${normalized}`, exact: true }))
    .toBeVisible();
});

test('ColorField preserves the edited color after invalid text', async () => {
  const { studio, block } = await renderSpecimen('ColorField');
  const hex = block.getByRole('textbox', { name: 'Bar color', exact: true });
  const readout = echo(block, 'Bar color');
  const editedColor = '#d9622b';

  await hex.fill(editedColor.toUpperCase());
  await studio.userEvent.tab();
  await expect.element(readout).toHaveTextContent(editedColor);

  for (const invalid of ['not a color', '#12']) {
    await hex.fill(invalid);
    await studio.userEvent.tab();
    await expect.element(hex).toHaveValue(editedColor);
    await expect.element(readout).toHaveTextContent(editedColor);
  }
});

test('Dropzone delivers all dropped files in order', async () => {
  onTestFinished(cleanup);
  const received: string[][] = [];
  const view = await render(
    <Dropzone
      title="Fonts"
      accept={['.woff2']}
      onFiles={(files) => received.push(files.map((file) => file.name))}
    />,
  );
  const transfer = new DataTransfer();
  transfer.items.add(new File(['first'], 'first.woff2'));
  transfer.items.add(new File(['second'], 'second.woff2'));
  (await view.getByText('Fonts', { exact: true }).findElement()).dispatchEvent(
    new DragEvent('drop', { bubbles: true, dataTransfer: transfer }),
  );
  expect(received).toEqual([['first.woff2', 'second.woff2']]);
});

test('Dropzone chooses multiple files in order', async () => {
  onTestFinished(cleanup);
  const received: string[][] = [];
  const view = await render(
    <Dropzone
      title="Fonts"
      accept={['.woff2']}
      onFiles={(files) => received.push(files.map((file) => file.name))}
    />,
  );
  // FileTrigger exposes its native input only through the chooser button.
  const input = view.container.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) throw new Error('Missing file chooser input');
  await userEvent.upload(input, [
    new File(['first'], 'first.woff2'),
    new File(['second'], 'second.woff2'),
  ]);
  expect(received).toEqual([['first.woff2', 'second.woff2']]);
});

test('Checkbox exposes its description separately from its label', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <Checkbox
      label="Use for new charts"
      description="New charts start with Herald now."
      value={false}
      onChange={() => {}}
    />,
  );
  await expect
    .element(view.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .toHaveAccessibleDescription('New charts start with Herald now.');
});

test('Button forwards initial focus to the requested action', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <>
      <Button>Delete theme</Button>
      <Button autoFocus>Cancel</Button>
    </>,
  );
  await expect.element(view.getByRole('button', { name: 'Cancel', exact: true })).toHaveFocus();
});

/** Drags a file over the element showing `text`, as a browser does before a drop. */
async function dragOver(view: Awaited<ReturnType<typeof render>>, text: string) {
  const transfer = new DataTransfer();
  transfer.items.add(new File(['{}'], 'wards.geojson'));
  const target = await view.getByText(text, { exact: true }).findElement();
  for (const type of ['dragenter', 'dragover'])
    target.dispatchEvent(
      new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }),
    );
}

test('Dropzone’s drop target is named by its title alone', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <Dropzone title="Drop a boundary file" accept={['.json']} onFile={() => {}} />,
  );
  await expect
    .element(view.getByRole('button', { name: 'Drop a boundary file', exact: true }))
    .toBeInTheDocument();
});

test('Dropzone shows its drop title while a file is over it, and keeps its title without one', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <>
      <Dropzone
        title="Drop a boundary file"
        dropTitle="Drop the file to upload it"
        accept={['.json']}
        onFile={() => {}}
      />
      <Dropzone title="Fonts" accept={['.woff2']} onFile={() => {}} />
    </>,
  );
  await dragOver(view, 'Drop a boundary file');
  await expect.element(view.getByText('Drop the file to upload it', { exact: true })).toBeVisible();
  await expect
    .element(view.getByText('Drop a boundary file', { exact: true }))
    .not.toBeInTheDocument();

  await dragOver(view, 'Fonts');
  await expect.element(view.getByText('Fonts', { exact: true })).toBeVisible();
});
