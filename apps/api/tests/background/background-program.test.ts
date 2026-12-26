/** Covers how the program starts itself again when it is a compiled binary. */
import { expect, test } from 'bun:test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startInBackground } from '../../src/background/program';
import { tempFolder } from '../helpers/temp-folder';
import { until } from '../helpers/until';

test("a background server ignores a shell's settings for another kind of server", async () => {
  const folder = tempFolder('openstudio-program-');
  const executable = join(folder, 'openstudio');
  const log = join(folder, 'background.log');
  await writeFile(executable, '#!/bin/sh\nprintenv | grep ^OPENSTUDIO_ | sort\necho done\n', {
    mode: 0o755,
  });
  startInBackground(
    {
      executable,
      script: '/$bunfs/root/openstudio',
      env: {
        PATH: process.env.PATH,
        OPENSTUDIO_TOKEN: 'mine',
        OPENSTUDIO_TOKEN_FILE: '/run/token',
        OPENSTUDIO_PUBLIC_URL: 'https://charts.example.org',
        OPENSTUDIO_TRUST_PROXY: '1',
        OPENSTUDIO_ACCOUNTS: '1',
        OPENSTUDIO_DOCKER: '1',
        OPENSTUDIO_LOG_LEVEL: 'debug',
      },
    },
    [],
    log,
  );
  await until('the program to finish', async () =>
    (await readFile(log, 'utf8')).endsWith('done\n'),
  );
  expect(await readFile(log, 'utf8')).toBe(
    'OPENSTUDIO_LOG_LEVEL=debug\nOPENSTUDIO_STARTED_BY=agent\ndone\n',
  );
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
