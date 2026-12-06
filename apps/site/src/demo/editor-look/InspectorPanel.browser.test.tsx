import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import './editor-look.css';
import { CheckRow } from './CheckRow';
import { InspectorPanel } from './InspectorPanel';

function Panel({ inert = false }: { inert?: boolean }) {
  const [checked, setChecked] = useState(false);
  return (
    <>
      <InspectorPanel title="Fields for the selected part" inert={inert}>
        <h3 className="demo-part">Series</h3>
        <CheckRow series="Acme" checked={checked} onChange={setChecked} inert={inert} />
      </InspectorPanel>
      <button type="button">Continue</button>
      <output aria-label="Highlighted series">{checked ? 'Acme' : 'None'}</output>
    </>
  );
}

it('names the panel group and lets its child controls act', async () => {
  const view = await render(<Panel />);
  const panel = view.getByRole('group', { name: 'Fields for the selected part' });
  const check = panel.getByRole('checkbox', { name: 'Highlight Acme' });
  await expect.element(panel.getByRole('heading', { name: 'Series' })).toBeVisible();
  await userEvent.tab();
  await expect.element(check).toHaveFocus();
  await expect.element(panel).not.toHaveFocus();
  await panel.getByText('Acme', { exact: true }).click();
  await expect.element(check).toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Highlighted series' }))
    .toHaveTextContent('Acme');
});

it('keeps the inert group and disabled child out of the tab order', async () => {
  const view = await render(<Panel inert />);
  const panel = view.getByRole('group', { name: 'Fields for the selected part' });
  const check = panel.getByRole('checkbox', { name: 'Highlight Acme' });
  for (const control of [panel, check]) {
    await expect.element(control).toHaveAttribute('aria-disabled', 'true');
    await expect.element(control).toHaveAttribute('title', 'Try this in the editor.');
  }
  await userEvent.tab();
  await expect.element(check).toBeDisabled();
  await expect.element(view.getByRole('button', { name: 'Continue' })).toHaveFocus();
  await expect.element(panel).not.toHaveFocus();
  await userEvent.keyboard(' ');
  await expect.element(check).not.toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Highlighted series' }))
    .toHaveTextContent('None');
  await panel.getByText('Acme', { exact: true }).click({ force: true });
  await expect.element(check).not.toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Highlighted series' }))
    .toHaveTextContent('None');
  await userEvent.tab();
  await expect.element(view.getByRole('button', { name: 'Continue' })).toHaveFocus();
});
