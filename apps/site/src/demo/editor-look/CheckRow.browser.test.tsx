import { useState } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import './editor-look.css';
import { CheckRow } from './CheckRow';

function Highlight({ inert = false, series = 'Acme' }: { inert?: boolean; series?: string }) {
  const [checked, setChecked] = useState(false);
  return (
    <fieldset>
      <legend>Highlight</legend>
      <CheckRow series={series} checked={checked} onChange={setChecked} inert={inert} />
      <output aria-label="Highlighted series">{checked ? series || 'Blank series' : 'None'}</output>
    </fieldset>
  );
}

it('toggles a checkbox through its visible series label and keyboard', async () => {
  const view = await render(<Highlight />);
  const group = view.getByRole('group', { name: 'Highlight' });
  const check = group.getByRole('checkbox', { name: 'Highlight Acme' });
  await expect.element(check).not.toBeChecked();
  await group.getByText('Acme', { exact: true }).click();
  await expect.element(check).toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Highlighted series' }))
    .toHaveTextContent('Acme');
  await userEvent.keyboard(' ');
  await expect.element(check).not.toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Highlighted series' }))
    .toHaveTextContent('None');
});

it('keeps an inert checkbox disabled and unchanged on click and Space', async () => {
  const view = await render(<Highlight inert />);
  const group = view.getByRole('group', { name: 'Highlight' });
  const check = group.getByRole('checkbox', { name: 'Highlight Acme' });
  await expect.element(check).toHaveAttribute('aria-disabled', 'true');
  await expect.element(check).toHaveAttribute('title', 'Try this in the editor.');
  await userEvent.tab();
  await expect.element(check).toBeDisabled();
  await expect.element(check).not.toHaveFocus();
  await userEvent.keyboard(' ');
  await expect.element(check).not.toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Highlighted series' }))
    .toHaveTextContent('None');
  await userEvent.keyboard('{Enter}');
  await expect.element(check).not.toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Highlighted series' }))
    .toHaveTextContent('None');
  await group.getByText('Acme', { exact: true }).click({ force: true });
  await expect.element(check).not.toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Highlighted series' }))
    .toHaveTextContent('None');
});

it('labels a blank series visibly and lets its label toggle the checkbox', async () => {
  const view = await render(<Highlight series="" />);
  const group = view.getByRole('group', { name: 'Highlight' });
  const check = group.getByRole('checkbox', { name: 'Highlight', exact: true });
  await expect.element(check).not.toBeChecked();
  await group.getByText('Blank series', { exact: true }).click();
  await expect.element(check).toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Highlighted series' }))
    .toHaveTextContent('Blank series');
});

it('server-renders inert inputs as natively disabled checkboxes', () => {
  const host = document.createElement('div');
  host.innerHTML = renderToString(<Highlight inert />);
  const input = host.querySelector('input');
  if (!(input instanceof HTMLInputElement)) throw new Error('Missing server checkbox');
  expect({ disabled: input.disabled, checked: input.checked }).toEqual({
    disabled: true,
    checked: false,
  });
  input.click();
  expect({ disabled: input.disabled, checked: input.checked }).toEqual({
    disabled: true,
    checked: false,
  });
});

it('uses landing row styles while keeping the visible label interactive', async () => {
  function LandingHighlight() {
    const [checked, setChecked] = useState(false);
    return (
      <>
        <style>{'.landing-series { font-size: 19px; }'}</style>
        <CheckRow
          className="landing-series"
          series="Acme"
          checked={checked}
          onChange={setChecked}
        />
      </>
    );
  }
  const view = await render(<LandingHighlight />);
  const label = view.getByText('Acme', { exact: true });
  expect(getComputedStyle(label.element()).fontSize).toBe('19px');
  await label.click();
  await expect.element(view.getByRole('checkbox', { name: 'Highlight Acme' })).toBeChecked();
});

it('loads its checkbox sizing without a frame', async () => {
  const view = await render(<Highlight />);
  const check = view.getByRole('checkbox', { name: 'Highlight Acme', exact: true }).element();
  const { width, height } = check.getBoundingClientRect();
  expect({ width, height }).toEqual({ width: 16, height: 16 });
});
