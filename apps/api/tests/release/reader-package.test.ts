/** A site's install, runtime and typecheck outside the OpenStudio workspace. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { newProject, serializeProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { choroplethProject, US_COUNTIES } from '@openstudio/core/test/fixtures/map-geographies';
import { filteredPublication, ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { chartProject } from '@openstudio/core/test/generate/charts';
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
    'package/NOTICE',
    'package/README.md',
    'package/counties-10m.js',
    'package/countries-50m.js',
    'package/index.d.ts',
    'package/index.js',
    'package/package.json',
    'package/states-10m.js',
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
    const chart = await reader.readChart(readFileSync('chart.studio.json', 'utf8'));
    let refused = false;
    try { await reader.readChart('[]'); } catch (error) { refused = error instanceof reader.ProjectFormatError; }
    console.log(JSON.stringify([Object.keys(reader), reader.OPENCHART_VERSION, chart.spec.data, refused]));
  `;
  const output = await command(['node', '--input-type=module', '-e', script], site);
  expect(JSON.parse(output)).toEqual([
    [
      'EmbedRefusedError',
      'GeographyLoadError',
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

const states = choroplethProject({ rows: [{ State: 'CA', Rate: 3 }] });
const counties = choroplethProject({
  set: US_COUNTIES,
  rows: [{ County: 'Washington', State: 'OR', Rate: 5 }],
  match: { columns: ['County', 'State'] },
});

async function readWithChunkLog() {
  const script = `
    import { readFileSync } from 'node:fs';
    import { registerHooks } from 'node:module';
    import { basename } from 'node:path';
    const loaded = [];
    registerHooks({
      load(url, context, next) {
        if (url.endsWith('.js')) loaded.push(basename(url));
        return next(url, context);
      }
    });
    const { readChart } = await import('${reader}');
    const reads = [];
    for (const text of JSON.parse(readFileSync('charts.json', 'utf8'))) {
      const { spec } = await readChart(text);
      const chunks = loaded.splice(0);
      if (spec.type !== 'map') {
        reads.push([spec.type ?? spec.mark, chunks]);
        continue;
      }
      const regions = spec.geo.features.objects[spec.geo.objectKey].geometries;
      const names = spec.data.map(row => regions.find(r => r.id === row['Region id']).properties.name);
      reads.push([spec.geo.objectKey, chunks, spec.data, names]);
    }
    console.log(JSON.stringify(reads));
  `;
  return command(['node', '--input-type=module', '-e', script], site);
}

test('plain Node loads just the requested atlas for each map and none for charts or tables', async () => {
  const projects = [chartProject('bar'), newProject(ratesTable), states, counties];
  await writeFile(
    join(site, 'charts.json'),
    JSON.stringify(projects.map((project) => serializeProject(project))),
  );
  const output = await readWithChunkLog();
  expect(JSON.parse(output)).toEqual([
    ['bar', ['index.js']],
    ['table', []],
    ['states', ['states-10m.js'], [{ State: 'CA', Rate: 3, 'Region id': '06' }], ['California']],
    [
      'counties',
      ['counties-10m.js'],
      [{ County: 'Washington', State: 'OR', Rate: 5, 'Region id': '41067' }],
      ['Washington County, OR'],
    ],
  ]);
});

test('a missing atlas rejects with the named geography and the Node import failure', async () => {
  await cp(installed, join(site, 'incomplete'), {
    recursive: true,
    filter: (path) => !path.endsWith('states-10m.js'),
  });
  await writeFile(join(site, 'states.studio.json'), serializeProject(states));
  const script = `
    import { readFileSync } from 'node:fs';
    import { readChart, GeographyLoadError } from './incomplete/index.js';
    try {
      await readChart(readFileSync('states.studio.json', 'utf8'));
    } catch (error) {
      if (!(error instanceof GeographyLoadError)) throw error;
      console.log(JSON.stringify([error.setName, error.message, error.cause.code]));
    }
  `;
  const output = await command(['node', '--input-type=module', '-e', script], site);
  expect(JSON.parse(output)).toEqual([
    'US states',
    'The US states boundaries could not be loaded. Check the connection and try again.',
    'ERR_MODULE_NOT_FOUND',
  ]);
});

test('a site typechecks the reader with only OpenChart installed', async () => {
  expect(await readFile(join(installed, 'index.d.ts'), 'utf8')).not.toContain('@openstudio/');
  await writeFile(
    join(site, 'site.mts'),
    `
    import { readChart, type ReadChart, OPENCHART_VERSION, NewerProjectError, ProjectFormatError,
      ImportRefusedError, EmbedRefusedError, GeographyLoadError } from '${reader}';
    import type { ChartSpec, GeoMapSpec, TableSpec, SequenceSpec } from '${core}';
    const pending: Promise<ReadChart> = readChart('');
    const chart: ReadChart = await pending;
    const setName: string = new GeographyLoadError('US states', { cause: new Error() }).setName;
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
