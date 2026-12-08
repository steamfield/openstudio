import { useRef, useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import { PasteBox, type PasteBoxProps } from './PasteBox';

function Paste({
  inert = false,
  label,
  placeholder,
}: Pick<PasteBoxProps, 'inert' | 'label' | 'placeholder'>) {
  const [value, setValue] = useState('City,Sales');
  const [submitted, setSubmitted] = useState('None');
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      <PasteBox
        value={value}
        onChange={setValue}
        onSubmit={setSubmitted}
        textareaRef={ref}
        inert={inert}
        label={label}
        placeholder={placeholder}
      />
      <button type="button" onClick={() => ref.current?.focus()}>
        Focus data
      </button>
      <output aria-label="Submitted data">{submitted}</output>
    </>
  );
}

it('edits and submits the data and exposes the textarea ref', async () => {
  const view = await render(<Paste />);
  const box = view.getByRole('textbox', { name: 'Your data' });
  await view.getByRole('button', { name: 'Focus data' }).click();
  await expect.element(box).toHaveFocus();
  await box.fill('City,Sales\nAustin,42');
  await expect.element(box).toHaveValue('City,Sales\nAustin,42');
  await view.getByRole('button', { name: 'Create chart' }).click();
  await expect
    .element(view.getByRole('status', { name: 'Submitted data' }))
    .toHaveTextContent('City,Sales Austin,42');
});

it('keeps the inert box and submit button focusable without editing or submitting', async () => {
  const view = await render(<Paste inert />);
  const box = view.getByRole('textbox', { name: 'Your data' });
  const submit = view.getByRole('button', { name: 'Create chart' });
  for (const control of [box, submit]) {
    await expect.element(control).toHaveAttribute('aria-disabled', 'true');
    await expect.element(control).toHaveAttribute('title', 'Try this in the editor.');
  }
  await userEvent.tab();
  await expect.element(box).toHaveFocus();
  await userEvent.keyboard('Changed{Enter} ');
  await expect.element(box).toHaveValue('City,Sales');
  await userEvent.tab();
  await expect.element(submit).toHaveFocus();
  await userEvent.keyboard('{Enter} ');
  await expect
    .element(view.getByRole('status', { name: 'Submitted data' }))
    .toHaveTextContent('None');
  await submit.click({ force: true });
  await expect
    .element(view.getByRole('status', { name: 'Submitted data' }))
    .toHaveTextContent('None');
});

it('accepts the landing paste label and placeholder without changing submission', async () => {
  const placeholder = 'Paste rows with a header row, from a spreadsheet or a CSV file';
  const view = await render(<Paste label="Paste a table" placeholder={placeholder} />);
  const box = view.getByRole('textbox', { name: 'Paste a table', exact: true });
  await expect.element(box).toHaveAttribute('placeholder', placeholder);
  await box.fill('City,Sales\nAustin,42');
  await view.getByRole('button', { name: 'Create chart' }).click();
  await expect
    .element(view.getByRole('status', { name: 'Submitted data' }))
    .toHaveTextContent('City,Sales Austin,42');
});

function LivePaste() {
  const [value, setValue] = useState('City,Sales');
  return (
    <>
      <style>{'.landing-label { line-height: 21px; } .landing-box { line-height: 25px; }'}</style>
      <PasteBox
        label="Paste a table"
        labelClassName="landing-label"
        textareaClassName="landing-box"
        value={value}
        onChange={setValue}
      />
    </>
  );
}

it('edits a live paste with landing styles and no submit action', async () => {
  const view = await render(<LivePaste />);
  const box = view.getByRole('textbox', { name: 'Paste a table', exact: true });
  await box.fill('City,Sales\nAustin,42');
  await expect.element(box).toHaveValue('City,Sales\nAustin,42');
  expect(view.getByRole('button').elements()).toEqual([]);
  expect(
    getComputedStyle(view.getByText('Paste a table', { exact: true }).element()).lineHeight,
  ).toBe('21px');
  expect(getComputedStyle(box.element()).lineHeight).toBe('25px');
});

it('loads its paste box styling without a frame', async () => {
  const view = await render(<Paste />);
  const box = view.getByRole('textbox', { name: 'Your data', exact: true }).element();
  const style = getComputedStyle(box);
  expect({
    border: style.borderTopWidth,
    padding: style.paddingTop,
    lineHeight: style.lineHeight,
  }).toEqual({ border: '1px', padding: '12px', lineHeight: '24px' });
});
