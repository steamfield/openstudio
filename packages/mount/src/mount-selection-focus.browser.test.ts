/** The host-facing mount contract for selection: the focus option and page scroll for charts, tables and maps. */
import '@opendata-ai/openchart-core/styles.css';
import { expect, onTestFinished, test } from 'vitest';
import { page } from 'vitest/browser';
import { bars, map, mount, table } from './mount.test-support';

for (const focus of [undefined, true, false]) {
  test(`chart selection with focus ${focus} draws the part and preserves page scroll`, async () => {
    const selected: unknown[] = [];
    const { container, mounted } = mount(bars, {
      interaction: 'select',
      onSelect: (part) => selected.push(part),
    });
    await mounted.whenDrawn();
    const reader = document.createElement('button');
    reader.textContent = 'Reader control';
    document.body.prepend(reader);
    onTestFinished(() => reader.remove());
    container.style.marginTop = '2000px';
    reader.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
    onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const before = { x: scrollX, y: scrollY };
    mounted.select({ type: 'chrome', key: 'title', path: '/chrome/title' }, { focus });
    expect({
      selected,
      outlined: container.querySelector('.oc-selection-overlay') !== null,
      active:
        document.activeElement === (focus === false ? reader : container.querySelector('svg')),
      scroll: { x: scrollX, y: scrollY },
    }).toEqual({
      selected: [{ type: 'chrome', key: 'title', path: '/chrome/title' }],
      outlined: true,
      active: true,
      scroll: before,
    });
  });
}

test('restoring a selected chart part during update leaves focus on the reader control', async () => {
  const selected: unknown[] = [];
  const { container, mounted } = mount(bars, {
    interaction: 'select',
    onSelect: (part) => selected.push(part),
  });
  await mounted.whenDrawn();
  const reader = document.createElement('button');
  reader.textContent = 'Reader control';
  document.body.prepend(reader);
  onTestFinished(() => reader.remove());
  reader.focus({ preventScroll: true });
  mounted.update(
    { ...bars, chrome: { title: 'Updated' } },
    {
      selectedElement: { type: 'chrome', key: 'title', path: '/chrome/title' },
    },
  );
  await mounted.whenDrawn();
  expect({
    title: page.getByText('Updated', { exact: true }).element().textContent,
    selected,
    outlined: container.querySelector('.oc-selection-overlay') !== null,
    active: document.activeElement?.textContent,
  }).toEqual({
    title: 'Updated',
    selected: [{ type: 'chrome', key: 'title', path: '/chrome/title' }],
    outlined: true,
    active: 'Reader control',
  });
});

test('table selection ignores the focus option while selecting and clearing its column', async () => {
  const { mounted } = mount(table, { interaction: 'select' });
  await mounted.whenDrawn();
  const reader = document.createElement('button');
  reader.textContent = 'Reader control';
  document.body.prepend(reader);
  onTestFinished(() => reader.remove());
  reader.focus();
  const columns = () =>
    page
      .getByRole('columnheader')
      .elements()
      .map((column) => ({
        text: column.textContent,
        selected: column.hasAttribute('data-selected'),
      }));
  for (const focus of [true, false]) {
    mounted.select({ type: 'column', key: 'value', index: 1 }, { focus });
    expect({ columns: columns(), active: document.activeElement?.textContent }).toEqual({
      columns: [
        { text: 'name', selected: false },
        { text: 'value', selected: true },
      ],
      active: 'Reader control',
    });
    mounted.select(null, { focus });
    expect({ columns: columns(), active: document.activeElement?.textContent }).toEqual({
      columns: [
        { text: 'name', selected: false },
        { text: 'value', selected: false },
      ],
      active: 'Reader control',
    });
  }
});

test('map selection ignores the focus option and leaves the drawing and focus alone', async () => {
  const { container, mounted } = mount(map, { interaction: 'select' });
  await mounted.whenDrawn();
  const reader = document.createElement('button');
  reader.textContent = 'Reader control';
  document.body.prepend(reader);
  onTestFinished(() => reader.remove());
  reader.focus();
  const drawing = container.innerHTML;
  for (const focus of [true, false]) {
    mounted.select({ type: 'chrome', key: 'title', path: '/chrome/title' }, { focus });
    expect({ drawing: container.innerHTML, active: document.activeElement?.textContent }).toEqual({
      drawing,
      active: 'Reader control',
    });
  }
});
