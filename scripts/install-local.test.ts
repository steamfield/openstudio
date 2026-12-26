/** Installing the command from a checkout: run with `bun test scripts/install-local.test.ts`. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { binFolder, InstallLocalError, installLocal } from './install-local';

let home: string;
let bin: string;

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'openstudio-install-')));
  bin = join(home, 'my bin');
});

afterEach(() => rmSync(home, { recursive: true, force: true }));

/** A checkout whose build writes a binary that prints `version`. */
function checkout(name: string, version: string) {
  const binary = join(home, name, 'apps/api/dist/openstudio-linux-x64');
  const build = () => {
    mkdirSync(dirname(binary), { recursive: true });
    writeFileSync(binary, `#!/bin/sh\n[ "$1" = --version ] && echo ${version}\n`);
    chmodSync(binary, 0o755);
  };
  return { binary, build };
}

function install(source: ReturnType<typeof checkout>, path = `/usr/bin:${bin}/`) {
  const lines: string[] = [];
  installLocal({ ...source, bin, path, print: (line) => lines.push(line) });
  return lines;
}

test('links the built binary into a new folder and prints its version', () => {
  const source = checkout('clone', '1.2.3');
  expect(install(source)).toEqual([`Installed openstudio 1.2.3 at ${bin}/openstudio`]);
  expect(readdirSync(bin)).toEqual(['openstudio']);
  expect(readlinkSync(join(bin, 'openstudio'))).toBe(source.binary);
});

test('says when the folder is not on the PATH', () => {
  expect(install(checkout('clone', '1.2.3'), '/usr/bin')).toEqual([
    `Installed openstudio 1.2.3 at ${bin}/openstudio`,
    `${bin} isn't on your PATH. Add it so shells and agents can find openstudio.`,
  ]);
});

test('replaces its own link from another checkout, even one that is gone', () => {
  install(checkout('old', '1.0.0'));
  rmSync(join(home, 'old'), { recursive: true });
  const next = checkout('new', '2.0.0');
  expect(install(next)).toEqual([`Installed openstudio 2.0.0 at ${bin}/openstudio`]);
  expect(readdirSync(bin)).toEqual(['openstudio']);
  expect(readlinkSync(join(bin, 'openstudio'))).toBe(next.binary);
});

test.each(['file', 'link'])("refuses a %s it didn't make, before building", (kind) => {
  const command = join(bin, 'openstudio');
  const other = join(home, 'other');
  mkdirSync(bin);
  writeFileSync(other, 'mine');
  if (kind === 'file') writeFileSync(command, 'mine');
  else symlinkSync(other, command);
  const source = checkout('clone', '1.2.3');
  expect(() => install(source)).toThrow(
    new InstallLocalError(
      `${command} wasn't made by this script. Move it away, or choose another folder with --dir.`,
    ),
  );
  expect({ text: readFileSync(command, 'utf8'), built: existsSync(source.binary) }).toEqual({
    text: 'mine',
    built: false,
  });
});

test.each([
  [[], '/home/ann/.local/bin'],
  [['--dir', '/opt/bin'], '/opt/bin'],
  [['--dir', 'tools'], '/work/tools'],
])('%j installs into %s', (argv, folder) => {
  expect(binFolder(argv, '/home/ann', '/work')).toBe(folder);
});

test.each([[['--dir']], [['--dir', '']], [['--force']], [['/opt/bin']]])(
  '%j shows how to use the command',
  (argv) => {
    expect(() => binFolder(argv, '/home/ann', '/work')).toThrow(
      new InstallLocalError('Use bun run install:local [--dir <bin>].'),
    );
  },
);
