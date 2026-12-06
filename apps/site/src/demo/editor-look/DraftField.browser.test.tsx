import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import './editor-look.css';
import { DraftField } from './DraftField';

function Draft({ disabled = false, error }: { disabled?: boolean; error?: string }) {
  const [value, setValue] = useState('Revenue');
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <>
      <DraftField
        field="title"
        label="Title"
        value={value}
        draft={draft}
        disabled={disabled}
        error={error}
        onDraft={setDraft}
        onCommit={(text) => {
          setValue(text);
          setDraft(null);
        }}
      />
      <button type="button">Leave field</button>
      <output aria-label="Committed title">{value}</output>
    </>
  );
}

it('keeps typing in a draft until Enter or blur commits it', async () => {
  const view = await render(<Draft />);
  const field = view.getByRole('textbox', { name: 'Title' });
  const saved = view.getByRole('status', { name: 'Committed title' });
  await field.fill('Sales');
  await expect.element(field).toHaveValue('Sales');
  await expect.element(saved).toHaveTextContent('Revenue');
  await userEvent.keyboard('{Enter}');
  await expect.element(saved).toHaveTextContent('Sales');
  await field.fill('Profit');
  await expect.element(saved).toHaveTextContent('Sales');
  await view.getByRole('button', { name: 'Leave field' }).click();
  await expect.element(field).toHaveValue('Profit');
  await expect.element(saved).toHaveTextContent('Profit');
});

it('names the disabled field and associates its refusal', async () => {
  const view = await render(<Draft disabled error="Title is too long" />);
  const field = view.getByRole('textbox', { name: 'Title' });
  await expect.element(field).toBeDisabled();
  await expect.element(field).toHaveValue('Revenue');
  await expect.element(field).toHaveAttribute('aria-invalid', 'true');
  await expect.element(field).toHaveAccessibleDescription('Title is too long');
});
