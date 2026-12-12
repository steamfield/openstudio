/** The shared takeover contract must press a hidden radio's visible label. */
import { useRef, useState } from 'react';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { click, DemoControl, type DemoEntry, DemoPointer, SegmentedRow, useDemo } from '../..';
import { describeDemo } from '../describe-demo';
import '../../editor-look/editor-look.css';
import '../../../styles/global.css';

const ENTRY: DemoEntry = {
  id: 'test/radio',
  kind: 'landing',
  island: 'RadioFixture',
  meta: async () => ({ title: 'Radio fixture', chapters: [] }),
};
const SCRIPT = [click({ role: 'radio', name: 'Tablet' })];
function RadioFixture() {
  const root = useRef<HTMLElement>(null);
  const [width, setWidth] = useState('tablet');
  const player = useDemo(
    root,
    SCRIPT,
    { reset: () => setWidth('phone'), showEnd: () => setWidth('tablet') },
    { id: ENTRY.id },
  );
  return (
    <section ref={root} aria-label="Radio fixture">
      <SegmentedRow
        legend="Width"
        options={[
          { value: 'phone', label: 'Phone' },
          { value: 'tablet', label: 'Tablet' },
          { value: 'desktop', label: 'Desktop' },
        ]}
        value={width}
        onChange={setWidth}
      />
      <DemoControl player={player} />
      <DemoPointer player={player} />
    </section>
  );
}
describeDemo(ENTRY, {
  script: SCRIPT,
  server: () => 'Tablet',
  edited: () => 'Desktop',
  render: async () => {
    const rendered = await render(<RadioFixture />);
    const root = page.getByRole('region', { name: 'Radio fixture', exact: true });
    const pick = (label: string) =>
      root.getByRole('radiogroup', { name: 'Width' }).getByText(label, { exact: true }).click();
    return {
      root,
      read: () =>
        ['Phone', 'Tablet', 'Desktop'].find((name) => {
          const radio = root.getByRole('radio', { name }).element();
          return radio instanceof HTMLInputElement && radio.checked;
        }),
      reset: () => pick('Phone'),
      edit: () => pick('Desktop'),
      unmount: rendered.unmount,
    };
  },
});
