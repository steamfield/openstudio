import { useState } from 'react';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import { UndoButton } from './UndoButton';

function History({
  initialLabel = 'Set the title',
  disabled = false,
}: {
  initialLabel?: string | null;
  disabled?: boolean;
}) {
  const [label, setLabel] = useState(initialLabel);
  return <UndoButton label={label} disabled={disabled} onUndo={() => setLabel(null)} />;
}

it('keeps the operation label casing and undoes on activation', async () => {
  const view = await render(<History />);
  const undo = view.getByRole('button', { name: 'Undo: Set the title', exact: true });
  await expect.element(undo).toBeEnabled();
  await undo.click();
  await expect
    .element(view.getByRole('button', { name: 'Nothing to undo yet', exact: true }))
    .toBeVisible();
});

it('names a null label Nothing to undo yet independently of disabled state', async () => {
  const view = await render(<History initialLabel={null} />);
  await expect
    .element(view.getByRole('button', { name: 'Nothing to undo yet', exact: true }))
    .toBeVisible();
});

it('uses the caller disabled state independently of the operation label', async () => {
  const view = await render(<History disabled />);
  const undo = view.getByRole('button', { name: 'Undo: Set the title', exact: true });
  await expect.element(undo).toBeDisabled();
  await view.rerender(<History disabled={false} />);
  await expect.element(undo).toBeEnabled();
});

it('loads the hero Undo pressed styling without a frame', async () => {
  const view = await render(
    <UndoButton className="desk-undo" label="Set the title" disabled={false} onUndo={() => {}} />,
  );
  const undo = view.getByRole('button', { name: 'Undo: Set the title', exact: true }).element();
  undo.setAttribute('data-demo-pressed', '');
  expect(getComputedStyle(undo).backgroundColor).toBe('rgb(246, 246, 244)');
});
