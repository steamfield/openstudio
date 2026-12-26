/** A site's install, runtime and typecheck outside the OpenStudio workspace. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { serializeProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { filteredPublication } from '@openstudio/core/test/fixtures/phase-3-projects';
import { processHarness } from '../helpers/process';

const root = resolve(import.meta.dirname, '../../../..');
const harness = processHarness();
afterAll(harness.cleanup);

const reader = '@opendata-ai/openstudio-reader';
const core = '@opendata-ai/openchart-core';
let site: string;
let installed: string;
let version: string;
let contents: string[];

async function command(argv: string[], cwd: string) {
  const { status, stdout, stderr } = await harness.command(argv, cwd);
  expect(status, stdout + stderr).toBe(0);
  return stdout.trim();
}

beforeAll(async () => {
  site = await harness.temp();
  const commit = (await command(['git', 'rev-parse', 'HEAD'], root)).slice(0, 7);
  const dirty = await command(['git', 'status', '--porcelain'], root);
  const output = join(site, 'packed reader');
  const packed = await command([process.execPath, 'run', 'pack:reader', '--out', output], root);
  const filename = `opendata-ai-openstudio-reader-${APP_VERSION}-${commit}${dirty ? '-dirty' : ''}.tgz`;
  const archive = join(output, filename);
  expect(packed.split('\n').at(-1)).toBe(archive);
  contents = (await command(['tar', '-tzf', archive], site)).split('\n').sort();
  await command(['tar', '-xzf', archive], site);
  const modules = join(site, 'node_modules');
  await mkdir(join(modules, '@opendata-ai'), { recursive: true });
  installed = join(modules, reader);
  await rename(join(site, 'package'), installed);
  const dependency = join(root, 'packages/reader/node_modules', core);
  await cp(dependency, join(modules, core), { recursive: true, dereference: true });
  version = JSON.parse(await readFile(join(modules, core, 'package.json'), 'utf8')).version;
}, 30_000);

test('packs only the reader and pins its one dependency to the installed version', async () => {
  expect(contents).toEqual([
    'package/LICENSE',
    'package/README.md',
    'package/index.d.ts',
    'package/index.js',
    'package/package.json',
  ]);
  const manifest = await readFile(join(installed, 'package.json'), 'utf8');
  expect(manifest).not.toMatch(/workspace:|catalog:/);
  const pkg = JSON.parse(manifest);
  expect(pkg.name).toBe(reader);
  expect(pkg.version).toBe(APP_VERSION);
  expect(pkg.dependencies).toEqual({ [core]: version });
  expect(pkg).not.toHaveProperty('scripts');
  expect(pkg).not.toHaveProperty('devDependencies');
});

test('plain Node reads only published rows and exports the refusal classes', async () => {
  const text = serializeProject(filteredPublication());
  await writeFile(join(site, 'chart.studio.json'), text);
  const script = `
    import { readFileSync } from 'node:fs';
    import * as reader from '${reader}';
    const chart = reader.readChart(readFileSync('chart.studio.json', 'utf8'));
    let refused = false;
    try { reader.readChart('[]'); } catch (error) { refused = error instanceof reader.ProjectFormatError; }
    console.log(JSON.stringify([Object.keys(reader), reader.OPENCHART_VERSION, chart.spec.data, refused]));
  `;
  const output = await command(['node', '--input-type=module', '-e', script], site);
  expect(JSON.parse(output)).toEqual([
    [
      'EmbedRefusedError',
      'ImportRefusedError',
      'NewerProjectError',
      'OPENCHART_VERSION',
      'ProjectFormatError',
      'readChart',
    ],
    version,
    [
      { Year: '2023', Rate: 0.2 },
      { Year: '2025', Rate: 0.3 },
    ],
    true,
  ]);
});

test('a site typechecks the reader with only OpenChart installed', async () => {
  expect(await readFile(join(installed, 'index.d.ts'), 'utf8')).not.toContain('@openstudio/');
  await writeFile(
    join(site, 'site.mts'),
    `
    import { readChart, type ReadChart, OPENCHART_VERSION, NewerProjectError, ProjectFormatError,
      ImportRefusedError, EmbedRefusedError } from '${reader}';
    import type { ChartSpec, GeoMapSpec, TableSpec, SequenceSpec } from '${core}';
    const chart: ReadChart = readChart('');
    const spec: ChartSpec | TableSpec | GeoMapSpec = chart.spec;
    const sequence: SequenceSpec | undefined = chart.sequence;
    const sql: string | undefined = chart.origin?.sql;
    const version: string = OPENCHART_VERSION;
    const newer: ProjectFormatError = new NewerProjectError(version);
    const column: string = new EmbedRefusedError('Year').column;
    const refusal: Error = new ImportRefusedError();
  `,
  );
  expect(
    await command(
      [
        join(root, 'node_modules/.bin/tsc'),
        '--noEmit',
        '--strict',
        '--module',
        'nodenext',
        '--target',
        'es2024',
        'site.mts',
      ],
      site,
    ),
  ).toBe('');
}, 30_000);
