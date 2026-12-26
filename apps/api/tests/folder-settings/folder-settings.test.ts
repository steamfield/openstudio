/** Exercises the folder boundary and live defaults over real files, links and editor saves. */

import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdir, rename, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { FolderSettingsState } from '@openstudio/library/folder-settings';
import { readFolderSettings } from '../../src/folder-settings/read';
import { createFolderSettings } from '../../src/folder-settings/watch';
import { tempFolder } from '../helpers/temp-folder';
import { until } from '../helpers/until';

const empty = { settings: {}, theme: null, problem: null };
const name = 'desk.theme.json';
const theme: StudioTheme = {
  format: 'openstudio-theme',
  version: 1,
  id: 'desk',
  name: 'Desk',
  fonts: [],
  config: { fonts: { family: '"Inter", sans-serif' } },
  footer: { attribution: false, brand: 'Desk' },
};
const settings = { theme: name, width: 705 };

function files() {
  const folder = tempFolder('studio-settings-');
  return { folder, file: join(folder, 'openstudio.json'), path: join(folder, name) };
}

test('a folder without openstudio.json has no defaults or problem', async () => {
  expect(await readFolderSettings(files().folder)).toEqual(empty);
});

test('a refused setting invalidates the whole settings file', async () => {
  const { folder, file } = files();
  await writeFile(file, '{"width":705,"height":-1}');
  expect(await readFolderSettings(folder)).toEqual({
    ...empty,
    problem: 'openstudio.json: "height" must be a whole number from 200 to 2400.',
  });
});

test.each(['directory', 'unreadable'])('openstudio.json cannot be read (%s)', async (kind) => {
  const { folder, file } = files();
  if (kind === 'directory') await mkdir(file);
  else {
    await writeFile(file, '{"width":705}');
    await chmod(file, 0);
  }
  expect(await readFolderSettings(folder)).toEqual({
    ...empty,
    problem: "OpenStudio can't read openstudio.json. Check the file and its permissions.",
  });
});

test('an outside settings link cannot supply defaults', async () => {
  const { folder, file } = files();
  const outside = files().file;
  await writeFile(outside, '{"width":705}');
  await symlink(outside, file);
  expect(await readFolderSettings(folder)).toEqual({
    ...empty,
    problem: 'openstudio.json must be inside this folder.',
  });
});

test.each(['absolute', 'parent segment', 'outside link'])(
  'refuses a theme path (%s)',
  async (kind) => {
    const { folder, file, path } = files();
    if (kind === 'outside link') {
      const other = files().path;
      await writeFile(other, JSON.stringify(theme));
      await symlink(other, path);
    } else {
      await mkdir(join(folder, 'sub'));
      await writeFile(path, JSON.stringify(theme));
    }
    let ref = name;
    if (kind === 'absolute') ref = path;
    if (kind === 'parent segment') ref = 'sub/../desk.theme.json';
    const requested = { ...settings, theme: ref };
    await writeFile(file, JSON.stringify(requested));
    expect(await readFolderSettings(folder)).toEqual({
      settings: requested,
      theme: null,
      problem: 'openstudio.json: "theme" must be inside this folder.',
    });
  },
);

test.each([
  ['missing', undefined, "desk.theme.json isn't there. New charts use the default theme."],
  [
    'malformed',
    '{',
    'desk.theme.json: This file is not a theme file. Choose a .theme.json file exported from OpenStudio.',
  ],
  ['invalid', '{}', 'desk.theme.json: The theme\'s "format" field must be "openstudio-theme".'],
  ['oversized', '{}', 'desk.theme.json: This file is too large to be a theme file.'],
  [
    'built-in',
    JSON.stringify({ ...theme, id: 'clarity' }),
    'desk.theme.json has the id of a built-in theme. Give it another id.',
  ],
] as const)('other settings survive a theme failure (%s)', async (kind, body, problem) => {
  const { folder, file, path } = files();
  await writeFile(file, JSON.stringify(settings));
  if (body) await writeFile(path, body);
  if (kind === 'oversized') await truncate(path, 12 * 1024 * 1024 + 1);
  expect(await readFolderSettings(folder)).toEqual({
    settings,
    theme: null,
    problem: `openstudio.json: ${problem}`,
  });
});

test.each([
  ['base', { fonts: { family: '"House Serif", Inter' } }],
  ['title', { ...theme.config, chrome: { title: { fontFamily: 'House Serif, Inter' } } }],
] as const)(
  'keeps a theme with a missing %s font and reports its first family',
  async (_, config) => {
    const { folder, file, path } = files();
    const custom = { ...theme, config };
    await writeFile(file, JSON.stringify(settings));
    await writeFile(path, JSON.stringify(custom));
    expect(await readFolderSettings(folder)).toEqual({
      settings,
      theme: custom,
      problem:
        "openstudio.json: desk.theme.json uses House Serif, which OpenStudio doesn't have. Charts draw in a fallback font.",
    });
  },
);

async function watching(folder: string) {
  const changes: FolderSettingsState[] = [];
  const errors: unknown[] = [];
  const live = await createFolderSettings(folder, { onError: (error) => errors.push(error) });
  onTestFinished(() => live.close());
  const unsubscribe = live.subscribe(() => changes.push(live.current()));
  return { live, changes, errors, unsubscribe };
}

test('a replacement theme and a new theme path each stay live through later edits', async () => {
  const { folder, file, path } = files();
  await writeFile(file, JSON.stringify(settings));
  await writeFile(path, JSON.stringify(theme));
  const { live, changes, errors } = await watching(folder);
  expect(live.current()).toEqual({ settings, theme, problem: null });
  const revised = { ...theme, name: 'Revised' };
  await writeFile(`${path}.tmp`, JSON.stringify(revised));
  await rename(`${path}.tmp`, path);
  await until('replacement', () => live.current().theme?.name === 'Revised');
  const next = { ...settings, theme: 'new/link.theme.json' };
  await mkdir(join(folder, 'new'));
  await symlink('../actual.theme.json', join(folder, next.theme));
  const target = join(folder, 'actual.theme.json');
  await writeFile(target, JSON.stringify(theme));
  await writeFile(`${file}.tmp`, JSON.stringify(next));
  await rename(`${file}.tmp`, file);
  await until('new theme', () => live.current().theme?.name === 'Desk');
  await writeFile(target, JSON.stringify(revised));
  await until('link target edit', () => live.current().theme?.name === 'Revised');
  expect({ changes, errors }).toEqual({
    changes: [
      { settings, theme: revised, problem: null },
      { settings: next, theme, problem: null },
      { settings: next, theme: revised, problem: null },
    ],
    errors: [],
  });
}, 8000);

test('a partial save and a server key clear on repair without restarting', async () => {
  const { folder, file } = files();
  const { live, changes, errors, unsubscribe } = await watching(folder);
  await writeFile(file, '{"width":');
  await until('partial file', () => live.current().problem !== null);
  await writeFile(file, '{"width":705}');
  await until('repair', () => live.current().settings.width === 705);
  await writeFile(file, '{"server":null}');
  await until('server key', () => live.current().problem !== null);
  unsubscribe();
  await rm(file);
  await until('settings removed', () => live.current().problem === null);
  expect({ changes, errors, current: live.current() }).toEqual({
    changes: [
      { ...empty, problem: 'openstudio.json is not valid JSON.' },
      { ...empty, settings: { width: 705 } },
      { ...empty, problem: "This folder's charts live on a server. Update OpenStudio." },
    ],
    errors: [],
    current: empty,
  });
}, 8000);
