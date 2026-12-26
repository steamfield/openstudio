import { resolveTheme } from '@opendata-ai/openchart-core';
import { expect, onTestFinished, test, vi } from 'vitest';
import { chartBackground } from '../test/chart-background';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { failThemeWrites } from '../test/storage';
import {
  editor,
  expectNotices,
  expectStoredTheme,
  herald,
  holdThemeTime,
  store,
  stroke,
} from '../test/theme-editor';
import { defaultTheme } from '../themes/theme-library';

test('edits the live draft, saves all edited paths and offers the update on the chart', async () => {
  const studio = await editor();
  const palette = resolveTheme(herald.config).colors.categorical.slice(0, 5);
  await stroke(studio, palette);
  for (const [name, value] of [
    ['Color 1', '#123456'],
    ['Muted', '#654321'],
    ['Title size', '30'],
  ]) {
    await studio.getByRole('textbox', { name, exact: true }).fill(value);
    await studio.userEvent.tab();
  }
  await expect.element(studio.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await stroke(studio, ['#123456', ...resolveTheme(herald.config).colors.categorical.slice(1, 5)]);
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const expected = structuredClone(herald);
  if (Array.isArray(expected.config.colors) || !expected.config.colors)
    throw new Error('Expected named theme colors');
  expected.config.colors.categorical = [
    '#123456',
    ...(expected.config.colors.categorical?.slice(1) ?? []),
  ];
  delete expected.config.colors.categoricalFill;
  expected.config.colors.muted = '#654321';
  expected.config.chrome = {
    ...expected.config.chrome,
    title: { ...expected.config.chrome?.title, fontSize: 30 },
  };
  expected.config.fonts = {
    ...expected.config.fonts,
    sizes: { ...expected.config.fonts?.sizes, title: 30 },
  };
  await expectStoredTheme(await store(), expected, 2);
  await expectNotices(studio, []);
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  await expect.poll(() => location.hash).toBe(studio.back);
  await expect
    .element(
      studio.getByText('“Herald” was updated. Apply it to this chart, or keep its current look.', {
        exact: true,
      }),
    )
    .toBeVisible();
});
test('discard restores both fields and the live drawing', async () => {
  const studio = await editor();
  const palette = resolveTheme(herald.config).colors.categorical.slice(0, 5);
  const original = palette[0];
  await stroke(studio, palette);
  await studio.getByRole('textbox', { name: 'Color 1', exact: true }).fill('#123456');
  await studio.userEvent.tab();
  await stroke(studio, ['#123456', ...resolveTheme(herald.config).colors.categorical.slice(1, 5)]);
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Color 1', exact: true }))
    .toHaveValue(original);
  await stroke(studio, palette);
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), herald, 1);
});
test('preview switches between dark and light sheets', async () => {
  const studio = await editor();
  const region = await studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .findElement();
  const rgb = () => {
    const color = chartBackground(region);
    const hex = color.replace('#', '');
    const channels = [0, 2, 4]
      .map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
      .map((channel) =>
        channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
      );
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  await expect.poll(rgb, RENDERED_DOWNLOAD).toBeGreaterThan(0.8);
  const svg = region.querySelector('svg');
  expect(svg).not.toBeNull();
  await studio
    .getByRole('radiogroup', { name: 'Preview', exact: true })
    .getByText('Dark', { exact: true })
    .click();
  await expect.poll(rgb, RENDERED_DOWNLOAD).toBeLessThan(0.2);
  expect(region.querySelector('svg')).toBe(svg);
  await studio
    .getByRole('radiogroup', { name: 'Preview', exact: true })
    .getByText('Light', { exact: true })
    .click();
  await expect.poll(rgb, RENDERED_DOWNLOAD).toBeGreaterThan(0.8);
  expect(region.querySelector('svg')).toBe(svg);
});
test('default is written immediately and clearing it names Clarity', async () => {
  const studio = await editor();
  await expectNotices(studio, []);
  await studio.getByText('Use for new charts', { exact: true }).click();
  const { id, name, config, footer } = herald;
  await expect.poll(async () => defaultTheme(await store())).toEqual({ id, name, config, footer });
  await expect
    .element(studio.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .toBeChecked();
  await expectNotices(studio, []);
  await expect
    .element(
      studio.getByText(
        'New charts start with Herald now. Charts you already made keep their theme.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expect.poll(async () => defaultTheme(await store())).toBeNull();
  await expect
    .element(studio.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .not.toBeChecked();
  await expectNotices(studio, []);
  await expect
    .element(
      studio.getByText(
        'New charts start with Clarity now. Charts you already made keep their theme.',
        { exact: true },
      ),
    )
    .toBeVisible();
  failThemeWrites();
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expectNotices(studio, [
    'The theme was not saved. This browser is out of space; delete charts or themes.',
  ]);
  await expect
    .element(studio.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .not.toBeChecked();
  await expect
    .element(studio.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .toHaveAccessibleDescription(
      'New charts start with Clarity now. Charts you already made keep their theme.',
    );
  expect(await defaultTheme(await store())).toBeNull();
  await expectStoredTheme(await store(), herald, 1);
});

test('palette paste refuses invalid colors and length, then saves the entire palette', async () => {
  const studio = await editor();
  await studio.getByRole('button', { name: 'Paste hex values', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Paste hex values', exact: true });
  const values = dialog.getByRole('textbox', { name: 'Hex values', exact: true });
  for (const [text, error] of [
    ['   ', 'A palette needs 2 to 12 colors.'],
    ['blue', '“blue” is not a hex color like #1d4e89.'],
    ['#123456', 'A palette needs 2 to 12 colors.'],
    [Array(13).fill('#123456').join(' '), 'A palette needs 2 to 12 colors.'],
  ]) {
    await values.fill(text);
    await dialog.getByRole('button', { name: 'Use colors', exact: true }).click();
    await expect
      .poll(async () => (await dialog.getByRole('alert').findElement()).textContent)
      .toBe(error);
  }
  await values.fill('#ABC, #123456');
  await dialog.getByRole('button', { name: 'Use colors', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const expected = structuredClone(herald);
  if (Array.isArray(expected.config.colors) || !expected.config.colors)
    throw new Error('Expected named colors');
  expected.config.colors.categorical = ['#aabbcc', '#123456'];
  delete expected.config.colors.categoricalFill;
  await expectStoredTheme(await store(), expected, 2);
  await expectNotices(studio, []);
});

test('stored CSS color names open as hex controls without changing the saved tokens', async () => {
  holdThemeTime();
  const { renderStudio } = await import('../test/studio');
  const cssTheme = {
    ...herald,
    config: {
      ...herald.config,
      colors: { background: 'white', text: 'black', categorical: ['red', 'rgb(0, 128, 0)'] },
    },
  };
  const studio = await renderStudio({ themes: { stored: [cssTheme] }, hash: '#/themes/herald' });
  for (const [name, value] of [
    ['Background', '#ffffff'],
    ['Text', '#000000'],
    ['Color 1', '#ff0000'],
    ['Color 2', '#008000'],
  ]) {
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toHaveValue(value);
  }
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('CSS colors');
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  await expectStoredTheme(await store(), { ...cssTheme, name: 'CSS colors' }, 2);
  await expectNotices(studio, []);
});

test('an empty stored palette can be filled without creating an undefined color', async () => {
  holdThemeTime();
  const { renderStudio } = await import('../test/studio');
  const empty = { ...herald, config: { ...herald.config, colors: { categorical: [] } } };
  const studio = await renderStudio({ themes: { stored: [empty] }, hash: '#/themes/herald' });
  await studio.getByRole('button', { name: 'Add a color', exact: true }).click();
  const defaults = resolveTheme().colors.categorical;
  const expected = [...defaults, defaults[0]];
  for (const [index, color] of expected.entries())
    await expect
      .element(studio.getByRole('textbox', { name: `Color ${index + 1}`, exact: true }))
      .toHaveValue(color);
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  await expectStoredTheme(
    await store(),
    { ...empty, config: { ...empty.config, colors: { categorical: expected } } },
    2,
  );
  await expectNotices(studio, []);
});

test('an empty name is refused without changing the saved theme and a corrected name saves', async () => {
  const studio = await editor();
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('');
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeDisabled();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveAccessibleDescription('Name the theme.');
  await expectNotices(studio, ['Name the theme.', 'Unsaved changes']);
  await expectStoredTheme(await store(), herald, 1);
  await expect.element(studio.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('');
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Recovered');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), { ...herald, name: 'Recovered' }, 2);
});

test('reopening palette paste clears the cancelled text and refusal', async () => {
  const studio = await editor();
  await studio.getByRole('button', { name: 'Paste hex values', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Paste hex values', exact: true });
  await dialog.getByRole('textbox', { name: 'Hex values', exact: true }).fill('blue');
  await dialog.getByRole('button', { name: 'Use colors', exact: true }).click();
  await expectNotices(studio, ['“blue” is not a hex color like #1d4e89.']);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(dialog).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Paste hex values', exact: true }).click();
  await expect
    .element(dialog.getByRole('textbox', { name: 'Hex values', exact: true }))
    .toHaveValue('');
  await expectNotices(studio, []);
});

test('keyboard palette reorder keeps focus on the moved color even with duplicate colors', async () => {
  const studio = await editor();
  await studio.getByRole('button', { name: 'Paste hex values', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Paste hex values', exact: true });
  await dialog
    .getByRole('textbox', { name: 'Hex values', exact: true })
    .fill('#123456 #123456 #abcdef');
  await dialog.getByRole('button', { name: 'Use colors', exact: true }).click();
  const palette = studio.getByRole('grid', { name: 'Categorical palette, in order', exact: true });
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .poll(() =>
      palette
        .getByRole('textbox')
        .elements()
        .map((input) => input.getAttribute('value')),
    )
    .toEqual(['#123456', '#123456', '#abcdef']);
  // Activate the new palette row after the paste dialog's focus restoration, before dragging.
  await palette.getByRole('textbox', { name: 'Color 3', exact: true }).click();
  const handle = palette.getByRole('button', { name: 'Move color 3', exact: true });
  (await handle.findElement()).focus();
  await expect.element(handle).toHaveFocus();
  onTestFinished(() => studio.userEvent.keyboard('{Escape}'));
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(handle).toHaveAccessibleDescription('Dragging. Press Enter to cancel drag.');
  await studio.userEvent.keyboard('{ArrowUp}');
  await studio.userEvent.keyboard('{ArrowUp}');
  await expect
    .element(
      palette.getByRole('button', { name: 'Insert between Color 1 and Color 2', exact: true }),
    )
    .toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .poll(async () =>
      Promise.all(
        (await palette.getByRole('textbox').elements()).map((input) => input.getAttribute('value')),
      ),
    )
    .toEqual(['#123456', '#abcdef', '#123456']);
  await expect.element(palette.getByRole('row', { name: 'Color 2', exact: true })).toHaveFocus();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  const expected = structuredClone(herald);
  if (!expected.config.colors || Array.isArray(expected.config.colors))
    throw new Error('Expected named colors');
  expected.config.colors.categorical = ['#123456', '#abcdef', '#123456'];
  delete expected.config.colors.categoricalFill;
  await expectStoredTheme(await store(), expected, 2);
});

test('name changes leave all four existing drawings undisturbed', async () => {
  const studio = await editor();
  await stroke(studio, resolveTheme(herald.config).colors.categorical.slice(0, 5));
  const sheet = await studio
    .getByRole('region', { name: 'Theme sheet', exact: true })
    .findElement();
  // Each drawing mounts, plays its entrance and redraws once its fonts load on its own schedule,
  // well after the line strokes appear. OpenChart marks a drawing that still owes that font
  // redraw `data-oc-fonts-state="pending"`, so the rename is watched only once all four are
  // drawn, none owes a redraw and no entrance animation is left to finish.
  const previews = ['Line', 'Bar', 'Map', 'Table'];
  await expect
    .poll(async () => {
      const drawn = [];
      for (const name of previews) {
        const region = await studio
          .getByRole('region', { name: `${name} preview`, exact: true })
          .findElement();
        if (region.querySelector('[data-oc-fonts-state="ready"] :is(svg, table)')) drawn.push(name);
      }
      return { drawn, animating: sheet.getAnimations({ subtree: true }).length };
    }, RENDERED_DOWNLOAD)
    .toEqual({ drawn: previews, animating: 0 });
  const changes: string[] = [];
  const observer = new MutationObserver((records) =>
    changes.push(...records.map((record) => record.type)),
  );
  observer.observe(sheet, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  onTestFinished(() => observer.disconnect());
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('A renamed theme');
  await expectNotices(studio, ['Unsaved changes']);
  expect(changes).toEqual([]);
});

test('an unavailable theme store explains how to recover without changing the default', async () => {
  const studio = await editor();
  const original = IDBObjectStore.prototype.put;
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'settings') throw new DOMException('Unavailable', 'InvalidStateError');
    return original.call(this, value, key);
  });
  onTestFinished(() => put.mockRestore());
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expectNotices(studio, [
    'Themes cannot be saved in this browser right now. Reload the page to try again.',
  ]);
  await expect
    .element(studio.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .not.toBeChecked();
  expect(await defaultTheme(await store())).toBeNull();
});

test('an unexpected export failure shows action-neutral recovery copy', async () => {
  const studio = await editor();
  const create = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    throw new Error('Download unavailable');
  });
  onTestFinished(() => create.mockRestore());
  await studio.getByRole('button', { name: 'Herald, theme menu', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Export theme', exact: true }).click();
  await expectNotices(studio, ['The theme action failed. Reload the page and try again.']);
  await expectStoredTheme(await store(), herald, 1);
});
