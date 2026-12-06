import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import { Tabs, useTabIds } from './Tabs';

function InspectorTabs() {
  const [selected, setSelected] = useState('refine');
  const ids = useTabIds<string>();
  return (
    <Tabs
      tabs={[
        { id: 'refine', name: 'Refine' },
        { id: 'chart-type', name: 'Chart type' },
      ]}
      selected={selected}
      onSelect={setSelected}
      label="Inspector"
      ids={ids}
      className="desk-tabs"
      tabClassName="desk-tab"
    />
  );
}

it('names the tabs and moves selection and focus with clicks and keys', async () => {
  const view = await render(<InspectorTabs />);
  const list = view.getByRole('tablist', { name: 'Inspector' });
  const refine = list.getByRole('tab', { name: 'Refine' });
  const chart = list.getByRole('tab', { name: 'Chart type' });
  await expect.element(refine).toHaveAttribute('aria-selected', 'true');
  await expect.element(chart).toHaveAttribute('aria-selected', 'false');
  await chart.click();
  await expect.element(chart).toHaveAttribute('aria-selected', 'true');
  await expect.element(refine).toHaveAttribute('aria-selected', 'false');
  for (const [key, selected, other] of [
    ['{ArrowRight}', refine, chart],
    ['{ArrowLeft}', chart, refine],
    ['{Home}', refine, chart],
    ['{End}', chart, refine],
  ] as const) {
    await userEvent.keyboard(key);
    await expect.element(selected).toHaveAttribute('aria-selected', 'true');
    await expect.element(selected).toHaveFocus();
    await expect.element(other).toHaveAttribute('aria-selected', 'false');
  }
});

it('loads the hero tab pressed styling without a frame', async () => {
  const view = await render(<InspectorTabs />);
  const tab = view.getByRole('tab', { name: 'Refine', exact: true }).element();
  tab.setAttribute('data-demo-pressed', '');
  expect(getComputedStyle(tab).backgroundColor).toBe('rgb(246, 246, 244)');
});
