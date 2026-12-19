/**
 * The data demo in Chromium, part two: pasted text, suggestions, the tabs and the search tab.
 * Real import reader, suggestions and chart drawn through `mountVisualization`; shared fixtures are in data.test-support.tsx.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '../../../styles/global.css';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { DATA_EDITED_CSV, DATA_SOURCE, DATA_SUBTITLE, DATA_TITLE } from '../../../landing/data';
import { categoryDirection, chart, chartText, playedDemo, seen } from './data.test-support';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the data demo', () => {
  test('text input draws immediately and cell edits retain every chart field', async () => {
    const error = vi.spyOn(console, 'error');
    const demo = await playedDemo();
    for (const [name, partial, full] of [
      ['Title', 'Seats', 'Seats by party'],
      ['Subtitle', 'Fictional', 'Fictional parliament'],
      ['Source', 'Demo', 'Demo data only'],
    ]) {
      const field = demo.getByRole('textbox', { name, exact: true });
      await userEvent.fill(field, partial);
      await expect.element(chart(demo).getByText(partial, { exact: true })).toBeVisible();
      await userEvent.fill(field, full);
      await userEvent.keyboard('{Enter}');
      await userEvent.click(demo.getByRole('textbox', { name: 'Paste a table' }));
      await expect.poll(() => chartText(demo)).toContain(full);
    }
    const box = demo.getByRole('textbox', { name: 'Paste a table' });
    await userEvent.fill(box, DATA_EDITED_CSV.replace('Conservatives,86', 'Conservatives,'));
    await expect
      .element(chart(demo))
      .toHaveAccessibleName(
        'Pie chart showing Seats by party with 6 series (Social Democrats, Conservatives, Greens, Liberals, Left Alliance, Independents) (6 data points)',
      );
    await userEvent.fill(box, DATA_EDITED_CSV.replace('Conservatives,86', 'Conservatives,invalid'));
    await expect.element(demo.getByText('party is text, seats is text')).toBeVisible();
    await expect
      .element(
        demo.getByText(
          'No chart type fits these columns yet. Charts need at least one column of numbers.',
        ),
      )
      .toBeVisible();
    await expect.element(chart(demo)).not.toBeInTheDocument();
    await userEvent.fill(box, DATA_EDITED_CSV.replace('Conservatives,86', 'Conservatives,80'));
    await expect.poll(() => chartText(demo)).toContain('Seats by party Fictional parliament');
    await expect.poll(() => chartText(demo)).toContain('Demo data only');
    expect([seen(demo).title, seen(demo).subtitle, seen(demo).source]).toEqual([
      'Seats by party',
      'Fictional parliament',
      'Demo data only',
    ]);
    for (const name of ['Subtitle', 'Source'])
      await userEvent.fill(demo.getByRole('textbox', { name, exact: true }), '');
    await expect.poll(() => chartText(demo)).not.toContain('Fictional parliament');
    await expect.poll(() => chartText(demo)).not.toContain('Demo data only');
    expect(error).not.toHaveBeenCalled();
  });

  test('picking another suggestion draws that chart type, and a new paste brings its own suggestions', async () => {
    const demo = await playedDemo();
    const suggestions = demo.getByRole('list', { name: 'Suggested for your data' });

    await userEvent.click(suggestions.getByRole('button', { name: 'Bar' }));
    await expect.element(chart(demo)).toHaveAccessibleName(/^Bar chart showing /);
    expect(seen(demo).suggestions.map((entry) => entry.picked)).toEqual([true, false, false]);

    const box = demo.getByRole('textbox', { name: 'Paste a table' });
    await userEvent.fill(box, 'month,visitors\n2024-01-01,120\n2024-02-01,180\n2024-03-01,150');
    await expect.element(demo.getByText('month is a date, visitors is a number')).toBeVisible();
    expect(seen(demo).suggestions).toEqual([
      { name: 'Line', reason: 'Follows visitors over month', picked: false },
      { name: 'Area', reason: 'Fills the area under visitors over month', picked: false },
      { name: 'Column', reason: 'Compares visitors by month in upright columns', picked: false },
    ]);
    await expect.element(demo.getByText('Pick a suggestion to draw it.')).toBeVisible();

    await userEvent.click(suggestions.getByRole('button', { name: 'Line' }));
    await expect.element(chart(demo)).toHaveAccessibleName(/^Line chart showing /);
    expect([seen(demo).title, seen(demo).subtitle, seen(demo).source]).toEqual(['', '', '']);
  });

  test.each([
    { kind: 'empty', text: '' },
    { kind: 'refused', text: 'party,seats\nGreens,41,extra' },
  ])(
    'an unrelated table replaces the old pick and chart text after the box is $kind',
    async ({ kind, text }) => {
      const demo = await playedDemo();
      expect([seen(demo).title, seen(demo).subtitle, seen(demo).source]).toEqual([
        DATA_TITLE,
        DATA_SUBTITLE,
        DATA_SOURCE,
      ]);
      // Column fits both tables, so a stale pick would stay pressed after the paste.
      await userEvent.click(demo.getByRole('button', { name: 'Column', exact: true }));
      await expect.poll(() => categoryDirection(demo)).toBe('horizontal');
      const box = demo.getByRole('textbox', { name: 'Paste a table', exact: true });
      await userEvent.fill(box, text);
      await expect
        .element(
          demo.getByText(
            kind === 'empty'
              ? 'Paste a table to see how each column reads.'
              : 'Row 2 has 3 values and the header has 2 columns.',
          ),
        )
        .toBeVisible();
      await userEvent.fill(box, 'month,visitors\n2024-01-01,120\n2024-02-01,180\n2024-03-01,150');
      await expect.element(demo.getByText('month is a date, visitors is a number')).toBeVisible();
      expect(seen(demo).suggestions).toEqual([
        { name: 'Line', reason: 'Follows visitors over month', picked: false },
        { name: 'Area', reason: 'Fills the area under visitors over month', picked: false },
        { name: 'Column', reason: 'Compares visitors by month in upright columns', picked: false },
      ]);
      await userEvent.click(demo.getByRole('button', { name: 'Line', exact: true }));
      await expect
        .element(chart(demo))
        .toHaveAccessibleName('Line chart showing What does your data show? (3 data points)');
      expect([seen(demo).title, seen(demo).subtitle, seen(demo).source]).toEqual(['', '', '']);
    },
  );

  test('a paste no chart fits says so and does not ask for a pick', async () => {
    const demo = await playedDemo();
    const box = demo.getByRole('textbox', { name: 'Paste a table' });
    await userEvent.fill(box, 'month,visitors\n2024-01-01,120\n2024-02-01,180');
    const pickNote = demo.getByText('Pick a suggestion to draw it.');
    await expect.element(pickNote).toBeVisible();

    await userEvent.fill(box, 'party,leader\nGreens,Ana\nLiberals,Ben');
    await expect.element(demo.getByText('party is text, leader is text')).toBeVisible();
    await expect
      .element(
        demo.getByText(
          'No chart type fits these columns yet. Charts need at least one column of numbers.',
        ),
      )
      .toBeVisible();
    expect(seen(demo).suggestions).toEqual([]);
    await expect.element(pickNote).not.toBeInTheDocument();
  });

  test('the arrow keys, Home and End move between the tabs and take focus with them', async () => {
    const demo = await playedDemo();
    const tab = (name: string) => demo.getByRole('tab', { name });
    const panel = (name: string) => demo.getByRole('tabpanel', { name });
    await userEvent.click(tab('Paste a table'));

    const steps: [string, string][] = [
      ['{ArrowRight}', 'Search public data'],
      ['{ArrowRight}', 'Paste a table'],
      ['{ArrowLeft}', 'Search public data'],
      ['{Home}', 'Paste a table'],
      ['{End}', 'Search public data'],
    ];
    for (const [key, name] of steps) {
      await userEvent.keyboard(key);
      await expect.element(tab(name)).toHaveAttribute('aria-selected', 'true');
      await expect.element(tab(name)).toHaveFocus();
      await expect.element(panel(name)).toBeVisible();
    }
  });

  test("a paste the reader can't read shows the reader's own refusal and no suggestions", async () => {
    const demo = await playedDemo();
    await userEvent.fill(
      demo.getByRole('textbox', { name: 'Paste a table' }),
      'party,seats\nGreens,41,extra',
    );
    await expect
      .element(demo.getByText('Row 2 has 3 values and the header has 2 columns.'))
      .toBeVisible();
    expect(seen(demo).suggestions).toEqual([]);
    await expect.element(chart(demo)).not.toBeInTheDocument();
  });

  test("the search tab links each query into the editor's find screen", async () => {
    const demo = await playedDemo();
    await userEvent.click(demo.getByRole('tab', { name: 'Search public data' }));
    const search = demo.getByRole('form', { name: 'Search public data' });
    const field = search.getByRole('textbox', { name: 'Search public data' });
    // The editor's find screen takes up to 500 characters.
    await expect.element(field).toHaveAttribute('maxlength', '500');
    await userEvent.fill(field, 'Rent by state');

    await expect
      .element(search.getByRole('link', { name: 'Search in the editor' }))
      .toHaveAttribute('href', '/app/#/new/find?q=Rent%20by%20state');
    const examples = demo
      .getByRole('tabpanel', { name: 'Search public data' })
      .getByRole('listitem')
      .elements()
      .map((item) => [item.textContent, item.querySelector('a')?.getAttribute('href')]);
    expect(examples).toEqual([
      ['Unemployment rate since 2000', '/app/#/new/find?q=Unemployment%20rate%20since%202000'],
      [
        'Median household income by state',
        '/app/#/new/find?q=Median%20household%20income%20by%20state',
      ],
      [
        'US electricity generation by source',
        '/app/#/new/find?q=US%20electricity%20generation%20by%20source',
      ],
    ]);
  });
});
