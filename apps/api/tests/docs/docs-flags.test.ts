/** The configuration reference documents every `openstudio local` option, and nothing else. */
import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { LOCAL_OPTIONS } from '../../src/cli/args';

const REFERENCE = resolve(
  import.meta.dirname,
  '../../../site/src/content/docs/configuration/reference.mdx',
);

/** Development-only options the reference leaves out on purpose. */
const UNDOCUMENTED = ['dev-proxy'];

test('the configuration reference lists exactly the options local mode accepts', async () => {
  const text = await readFile(REFERENCE, 'utf8');
  const options = text.slice(text.indexOf('## Options'), text.indexOf('## Environment variables'));
  const documented = [...options.matchAll(/^\| `--([a-z-]+)` \|/gm)].map((match) => match[1]);
  const accepted = Object.keys(LOCAL_OPTIONS).filter((name) => !UNDOCUMENTED.includes(name));
  expect(documented.toSorted()).toEqual(accepted.toSorted());
});

test('the reference lists exactly the server environment variables', async () => {
  const [reference, ...sources] = await Promise.all([
    readFile(REFERENCE, 'utf8'),
    ...[
      'main.ts',
      'cli/args.ts',
      'cli/backups.ts',
      'cli/first-admin.ts',
      'cli/mail.ts',
      'cli/oidc.ts',
      'cli/publishing.ts',
    ].map((file) => readFile(resolve(import.meta.dirname, '../../src', file), 'utf8')),
  ]);
  const table = reference.slice(
    reference.indexOf('## Environment variables'),
    reference.indexOf('## Commands'),
  );
  const documented = [...table.matchAll(/^\| `(OPENSTUDIO_[A-Z0-9_]+)` \|/gm)].map(
    (match) => match[1],
  );
  const read = [...sources.join('\n').matchAll(/(?:process\.)?env\.(OPENSTUDIO_[A-Z0-9_]+)/g)].map(
    (match) => match[1],
  );
  expect(documented.toSorted()).toEqual([...new Set([...read, 'OPENSTUDIO_DOCKER'])].toSorted());
});

test('the reference lists backup and restore commands', async () => {
  const reference = await readFile(REFERENCE, 'utf8');
  const section = reference.slice(reference.indexOf('## Commands'), reference.indexOf('## Next'));
  expect(
    [...section.matchAll(/^- `(openstudio (?:backup|restore))\b[^`]*`/gm)].map((match) => match[1]),
  ).toEqual(['openstudio backup', 'openstudio restore']);
});

test('the backup and restore refusals are quoted from the server', async () => {
  const [docs, ...sources] = await Promise.all([
    readFile(
      resolve(
        import.meta.dirname,
        '../../../site/src/content/docs/configuration/troubleshooting.mdx',
      ),
      'utf8',
    ),
    ...['backup.ts', 'backup-command.ts', 'cli/args.ts', 'file-store/folder-lock.ts'].map((file) =>
      readFile(resolve(import.meta.dirname, '../../src', file), 'utf8'),
    ),
  ]);
  const section = docs.slice(
    docs.indexOf('## Backup and restore'),
    docs.indexOf('## Static build'),
  );
  const quotes = [...section.matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1]);
  expect(quotes).toEqual([
    'Set OPENSTUDIO_BACKUP_DIR to an absolute path.',
    'Choose an OPENSTUDIO_BACKUP_DIR outside the charts and .openstudio folders.',
    'Use openstudio backup [folder].',
    'Use openstudio restore <backup folder> <new folder>.',
    `The chart folder \${folder} does not exist. Choose an existing folder.`,
    `Choose a chart folder. \${folder} is not a folder.`,
    `The server using \${folder} doesn't take backups while it runs. Stop it, then run openstudio backup again.`,
    `Could not reach the server using \${folder} at \${key.url}. Check that it is running, or stop it and run openstudio backup again.`,
    `The server using \${folder} runs on another host (\${host}). Run this command where the server runs. For Docker, run: docker compose exec openstudio bun /app/main.js backup /data`,
    'A backup is already running. Wait for it to finish.',
    `Cannot write the backup to \${directory}. Check that the folder exists and OpenStudio can write to it.`,
    `There is not enough space for the backup in \${directory}. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk.`,
    `Restore into a new or empty folder. \${folder} already has files.`,
    `\${snapshot} is not an OpenStudio backup. Choose a folder inside backups/ that holds backup.json.`,
    'This backup was made by a newer OpenStudio. Update this install, then restore it.',
    'Choose a restore folder outside the snapshot.',
  ]);
  expect(quotes.filter((quote) => !sources.some((source) => source.includes(quote)))).toEqual([]);
});

test('Docker restore instructions use the image entrypoint and a second bind mount', async () => {
  for (const file of ['docker', 'back-up-and-upgrade']) {
    const docs = await readFile(
      resolve(import.meta.dirname, `../../../site/src/content/docs/self-hosting/${file}.mdx`),
      'utf8',
    );
    expect(
      [...docs.matchAll(/^docker compose run --rm -v .*$/gm)].map((match) => match[0]),
    ).toEqual([
      'docker compose run --rm -v ./restored:/restored openstudio restore /data/backups/<name> /restored',
    ]);
    expect(docs).toContain('user:');
    expect(docs).toContain('./restored:/data');
  }
});
