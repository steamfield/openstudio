/** Late registration of real bundled fonts through the shared mount. */
import '@opendata-ai/openchart-core/styles.css';
import { mapOf } from '@openstudio/core/spec-kind';
import { choroplethProject } from '@openstudio/core/test/fixtures/map-geographies';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { drawnGeometry, fontSpec, loadLateFace } from '../test/fonts';
import { mount } from './mount.test-support';

test.each(['bar', 'choropleth'] as const)(
  'a %s remeasures a face registered after its first draw',
  async (type) => {
    const family = `Late mount ${type}`;
    const spec = fontSpec(type, family);
    const { container, mounted } = mount(spec);
    await mounted.whenDrawn();
    if (type === 'choropleth')
      await page
        .getByLabelText(/^Map showing/)
        .first()
        .hover({ position: { x: 1, y: 1 } });
    const fallback = drawnGeometry(container);
    await loadLateFace(family);
    const fresh = mount(spec);
    await fresh.mounted.whenDrawn();
    const expected = drawnGeometry(fresh.container);
    expect(expected).not.toEqual(fallback);
    await expect.poll(() => drawnGeometry(container)).toEqual(expected);
  },
);

test.each(['bar', 'choropleth'] as const)(
  'a %s remeasures its updated chrome in a spaced quoted font stack',
  async (type) => {
    const family = `Updated mount, ${type}`;
    const spec = fontSpec(type, 'monospace');
    const { container, mounted } = mount(spec);
    await mounted.whenDrawn();
    const next = fontSpec(type, family);
    // Only the title uses the late face; the body stays in its original font.
    next.theme.fonts.family = 'monospace';
    next.theme.chrome.title.fontFamily = `  "Absent, fallback",   "${family}", monospace  `;
    mounted.update(next);
    await mounted.whenDrawn();
    if (type === 'choropleth')
      await page
        .getByLabelText(/^Map showing/)
        .first()
        .hover({ position: { x: 1, y: 1 } });
    const fallback = drawnGeometry(container);
    await loadLateFace(family);
    const fresh = mount(next);
    await fresh.mounted.whenDrawn();
    const expected = drawnGeometry(fresh.container);
    expect(expected).not.toEqual(fallback);
    await expect.poll(() => drawnGeometry(container)).toEqual(expected);
  },
);

test('an unrelated face leaves a settled drawing undisturbed', async () => {
  const { container, mounted } = mount(fontSpec('bar', 'Unloaded unused chart face'));
  await mounted.whenDrawn();
  const changes: MutationRecord[] = [];
  const observer = new MutationObserver((records) => changes.push(...records));
  observer.observe(container, {
    attributes: true,
    childList: true,
    subtree: true,
    characterData: true,
  });
  onTestFinished(() => observer.disconnect());
  await loadLateFace('Unrelated loaded face');
  changes.push(...observer.takeRecords());
  expect(changes).toEqual([]);
});

test('a late face redraw keeps the selected title, dark mode and armed placement tool', async () => {
  const family = 'Late editing face';
  const spec = fontSpec('bar', family);
  const tools: unknown[] = [];
  const { container, mounted } = mount(spec, {
    interaction: 'edit',
    onPlacementToolChange: (tool) => tools.push(tool),
  });
  await mounted.whenDrawn();
  mounted.setDarkMode('force');
  await mounted.whenDrawn();
  const title = { type: 'chrome', key: 'title', path: '/chrome/title' } as const;
  mounted.select(title, { focus: false });
  mounted.setPlacementTool({ type: 'text' });
  const fallback = drawnGeometry(container);
  expect(tools).toEqual([]);
  await loadLateFace(family);
  const fresh = mount(spec, { interaction: 'edit', darkMode: 'force', selectedElement: title });
  await fresh.mounted.whenDrawn();
  fresh.mounted.setPlacementTool({ type: 'text' });
  const expected = drawnGeometry(fresh.container);
  expect(expected).not.toEqual(fallback);
  await expect.poll(() => drawnGeometry(container)).toEqual(expected);
  expect(container.querySelector('svg > rect')?.getAttribute('fill')).toBe('#09090b');
  expect(tools).toEqual([]);
  mounted.setInteraction('read');
  expect(tools).toEqual([null]);
});

test('a late map font keeps the pinned region and dark mode while the title reflows', async () => {
  const family = 'Late pinned map';
  const original = fontSpec('choropleth', family);
  // This map pins California's displayed geometry and rate independently of the generated rows.
  const map = mapOf(choroplethProject().spec);
  if (!map) throw new Error('Expected the states fixture to be a map.');
  const { chrome, theme, width, animation } = original;
  const spec = { ...map, chrome, theme, width, animation };
  const inspections: unknown[] = [];
  const { container, mounted } = mount(spec, {
    darkMode: 'force',
    onInspect: (pin) => inspections.push(pin),
  });
  await mounted.whenDrawn();
  await page.getByRole('listitem', { name: /^California/ }).click();
  const datum = { State: 'California', Rate: 5.4 };
  const pin = {
    preview: null,
    pinned: [{ observation: JSON.stringify(datum), persistent: false, datum, state: 'visible' }],
    announcement: 'Observation pinned.',
  };
  await expect.poll(() => inspections.at(-1)).toEqual(pin);
  await page
    .getByLabelText(/^Map showing/)
    .first()
    .hover({ position: { x: 1, y: 1 } });
  const before = drawnGeometry(container);
  await loadLateFace(family);
  const fresh = mount(spec, { darkMode: 'force' });
  await fresh.mounted.whenDrawn();
  const expected = drawnGeometry(fresh.container);
  expect(expected).not.toEqual(before);
  await expect.poll(() => drawnGeometry(container)).toEqual(expected);
  expect(container.querySelector('svg > rect')?.getAttribute('fill')).toBe('#09090b');
  expect(inspections.at(-1)).toEqual(pin);
});

test('destroy releases font listeners and pending draw waiters', async () => {
  const errors: (string | null)[] = [];
  const { container, mounted } = mount(fontSpec('bar', 'Destroyed late face'), {
    onError: (error) => errors.push(error),
  });
  // Destroy before the font-aware waiter can request its next draw.
  const waiting = mounted.whenDrawn();
  const before = [...errors];
  mounted.destroy();
  await expect(waiting).rejects.toThrow('The visualization has been destroyed.');
  await loadLateFace('Destroyed late face');
  expect({ contents: container.innerHTML, errors }).toEqual({ contents: '', errors: before });
});

test('a failed font redraw reports its error and a good update recovers', async () => {
  const family = 'Failed font redraw';
  const spec = fontSpec('bar', family);
  const errors: (string | null)[] = [];
  const { container, mounted } = mount(spec, { onError: (error) => errors.push(error) });
  await mounted.whenDrawn();
  // Canvas is a browser dependency; fail real measurement rather than a studio module.
  const measurement = vi
    .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
    .mockImplementation(() => {
      throw new Error('Text measurement failed.');
    });
  onTestFinished(() => measurement.mockRestore());
  await loadLateFace(family);
  await expect.poll(() => errors.at(-1)).toBe('Text measurement failed.');
  await expect(mounted.whenDrawn()).rejects.toThrow('Text measurement failed.');
  expect({ error: errors.at(-1), size: mounted.size(), contents: container.innerHTML }).toEqual({
    error: 'Text measurement failed.',
    size: { width: 0, height: 0 },
    contents: '',
  });
  measurement.mockRestore();
  mounted.update(spec);
  await mounted.whenDrawn();
  const fresh = mount(spec);
  await fresh.mounted.whenDrawn();
  expect({ error: errors.at(-1), geometry: drawnGeometry(container) }).toEqual({
    error: null,
    geometry: drawnGeometry(fresh.container),
  });
});

test('a table reflows in a late face while keeping its reader search and column selection', async () => {
  const family = 'Late table face';
  const spec = fontSpec('table', family);
  if (!('type' in spec) || spec.type !== 'table') throw new Error('Expected a table.');
  const { container, mounted } = mount({ ...spec, search: true }, { interaction: 'select' });
  await mounted.whenDrawn();
  const field = spec.columns[0].key;
  mounted.select({ type: 'column', key: field, index: 0 });
  // This value comes from a pinned generated series; the search leaves a genuine reader state.
  const term = 'Texas';
  await page.getByRole('searchbox').fill(term);
  const rows = () =>
    page
      .getByRole('row')
      .elements()
      .map((row) => row.textContent);
  const before = ['StateLife expectancyDetails', 'Texas2MoreLife expectancy2'];
  await expect.poll(rows).toEqual(before);
  const selected = () =>
    page
      .getByRole('button', { pressed: true })
      .elements()
      .map((button) => button.textContent);
  expect(selected()).toEqual(['State']);
  const title = page.getByText('Wide letters measure the changing shape of this title', {
    exact: true,
  });
  const fallbackHeight = title.element().getBoundingClientRect().height;
  const changes: MutationRecord[] = [];
  const observer = new MutationObserver((records) => changes.push(...records));
  observer.observe(container, {
    attributes: true,
    childList: true,
    subtree: true,
    characterData: true,
  });
  onTestFinished(() => observer.disconnect());
  await loadLateFace(family);
  changes.push(...observer.takeRecords());
  expect(changes).toEqual([]);
  await expect.element(page.getByRole('searchbox')).toHaveValue(term);
  expect({ rows: rows(), selected: selected() }).toEqual({ rows: before, selected: ['State'] });
  const actual = title.element().getBoundingClientRect();
  const fresh = mount(spec);
  await fresh.mounted.whenDrawn();
  const expected = page
    .elementLocator(fresh.container)
    .getByText('Wide letters measure the changing shape of this title', { exact: true })
    .element()
    .getBoundingClientRect();
  expect(expected.height).not.toBe(fallbackHeight);
  expect({ width: actual.width, height: actual.height }).toEqual({
    width: expected.width,
    height: expected.height,
  });
});
