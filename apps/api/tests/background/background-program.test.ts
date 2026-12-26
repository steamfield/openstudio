/** Covers how the program starts itself again when it is a compiled binary. */
import { expect, test } from 'bun:test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startInBackground } from '../../src/background/program';
import { tempFolder } from '../helpers/temp-folder';
import { until } from '../helpers/until';

test('a background server gets no token of its own, so it uses the one in the folder', async () => {
  const folder = tempFolder('openstudio-program-');
  const executable = join(folder, 'openstudio');
  const log = join(folder, 'background.log');
  await writeFile(executable, '#!/bin/sh\nprintenv OPENSTUDIO_TOKEN || echo none\n', {
    mode: 0o755,
  });
  startInBackground(
    { executable, script: '/$bunfs/root/openstudio', env: { OPENSTUDIO_TOKEN: 'mine' } },
    [],
    log,
  );
  await until('the program to finish', async () => (await readFile(log, 'utf8')).endsWith('\n'));
  expect(await readFile(log, 'utf8')).toBe('none\n');
});

test('a compiled binary is started without a script, and its output follows what the log holds', async () => {
  const folder = tempFolder('openstudio-program-');
  const executable = join(folder, 'openstudio');
  const log = join(folder, 'background.log');
  await writeFile(log, 'before\n');
  await writeFile(executable, '#!/bin/sh\necho "$OPENSTUDIO_STARTED_BY: $*"\necho done >&2\n', {
    mode: 0o755,
  });
  startInBackground(
    { executable, script: '/$bunfs/root/openstudio', env: process.env },
    ['local', '/charts'],
    log,
  );
  await until('the program to finish', async () => (await readFile(log, 'utf8')).includes('done'));
  expect(await readFile(log, 'utf8')).toBe('before\nagent: local /charts\ndone\n');
});
