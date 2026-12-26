/** Size-only shared graph experiment. No products, tests or package exports are changed. */
import { mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { compareVanilla } from './vanilla.mjs';

const root = resolve('packages/embed');
const runtime = resolve(root, 'src/runtime.ts');
const mount = resolve('packages/mount/src/index.ts');
const kinds = ['chart', 'table', 'map', 'sequence'];
const input = Object.fromEntries(kinds.map((kind) => [kind, runtime + '?reader=' + kind]));
const mountIds = kinds.map((kind) => mount + '?reader=' + kind);

function specialize(code, id) {
  const [file, kind] = id.split('?reader=');
  if (!kinds.includes(kind)) return;
  if (file === runtime) {
    if (!code.includes("from '@openstudio/mount'")) throw Error('Mount import moved');
    if (kind !== 'sequence') {
      const start = code.indexOf('if (mounted.sequence) {');
      const end = code.indexOf('if (chart.getTheData)', start);
      if (start < 0 || end < 0) throw Error('Controls moved');
      code = code.slice(0, start) + code.slice(end);
    }
    return code.replace("'@openstudio/mount'", JSON.stringify(mountIds[kinds.indexOf(kind)]));
  }
  if (file !== mount) return;
  const old = "import { loadRenderer } from './load';";
  if (!code.includes(old)) throw Error('Renderer import moved');
  const fixed =
    kind === 'sequence'
      ? "import { createRenderer as chart } from './chart'; import { createRenderer as player } from './sequence'; const loadRenderer = k => k === 'sequence' ? player : chart;"
      : "import { createRenderer } from './" +
        kind +
        "'; const loadRenderer = () => createRenderer;";
  return code.replace(old, fixed);
}

async function measure(mode, alias) {
  const result = await build({
    root,
    configFile: false,
    resolve: { alias },
    base: './',
    logLevel: 'error',
    worker: { rollupOptions: { output: { entryFileNames: 'runtime/[name]-[hash].js' } } },
    plugins: [{ name: 'fixed-readers', enforce: 'pre', transform: specialize }],
    build: {
      write: false,
      minify: true,
      rollupOptions: {
        input,
        output: {
          entryFileNames: 'runtime/[name].js',
          chunkFileNames: 'runtime/[name]-[hash].js',
          assetFileNames: 'runtime/[name]-[hash][extname]',
        },
      },
    },
  });
  const chunks = new Map(
    result.output.filter((c) => c.type === 'chunk').map((c) => [c.fileName, c]),
  );
  const union = new Set();
  const report = (kind, seen) => {
    const sum = (f) => [...seen].reduce((n, key) => n + f(chunks.get(key).code), 0);
    console.log(
      [
        mode,
        kind,
        sum(Buffer.byteLength),
        sum((code) => gzipSync(code, { level: 9 }).length),
        seen.size,
      ].join(','),
    );
  };
  for (const kind of kinds.slice(0, 3)) {
    const seen = new Set();
    function visit(key) {
      if (seen.has(key)) return;
      const chunk = chunks.get(key);
      if (!chunk) throw Error('Missing chunk ' + key);
      seen.add(key);
      union.add(key);
      for (const child of chunk.imports) visit(child);
    }
    visit('runtime/' + kind + '.js');
    const modules = [...seen].flatMap((key) => Object.keys(chunks.get(key).modules));
    if (!modules.includes(resolve('packages/mount/src', kind + '.ts')))
      throw Error('Missing adapter ' + kind);
    report(kind, seen);
  }
  report('mixed', union);
  report('all', new Set(chunks.keys()));
}

async function compareEngine(checkout) {
  const studio = process.cwd();
  const source = resolve(checkout, 'packages/engine');
  const tsup = createRequire(resolve(source, 'package.json'))('tsup');
  const installed = await realpath('packages/mount/node_modules/@opendata-ai/openchart-engine');
  const scratch = await mkdtemp(resolve(tmpdir(), 'engine-graph-'));
  try {
    await symlink(resolve(installed, '../..'), resolve(scratch, 'node_modules'), 'dir');
    const engines = [];
    for (const variant of ['control', 'roots']) {
      const entries = ['index', 'internal'];
      if (variant === 'roots')
        entries.push(
          'compile/chart',
          'compile/layer',
          'tables/compile-table',
          'geo/compile-geo-map',
        );
      const outDir = resolve(scratch, variant);
      process.chdir(source);
      await tsup.build({
        config: false,
        silent: true,
        dts: false,
        format: ['esm'],
        sourcemap: true,
        external: ['@opendata-ai/openchart-core'],
        outDir,
        entry: Object.fromEntries(
          entries.map((name) => [name, resolve(source, 'src', name + '.ts')]),
        ),
      });
      process.chdir(studio);
      engines.push([
        variant,
        ['', '/internal'].map((suffix) => ({
          find: new RegExp('^@opendata-ai/openchart-engine' + suffix + '$'),
          replacement: resolve(outDir, (suffix.slice(1) || 'index') + '.js'),
        })),
      ]);
    }
    const core = await realpath('packages/mount/node_modules/@opendata-ai/openchart-core');
    engines.push([
      'source',
      [
        { find: /^@opendata-ai\/openchart-engine$/, replacement: resolve(source, 'src/index.ts') },
        {
          find: /^@opendata-ai\/openchart-engine\/internal$/,
          replacement: resolve(source, 'src/internal.ts'),
        },
        { find: /^@opendata-ai\/openchart-core$/, replacement: resolve(core, 'dist/index.js') },
        {
          find: /^@opendata-ai\/openchart-core\/internal$/,
          replacement: resolve(core, 'dist/internal.js'),
        },
      ],
    ]);
    const vanilla = resolve(checkout, 'packages/vanilla/src');
    const rawVanilla = [
      { find: /^@opendata-ai\/openchart-vanilla$/, replacement: resolve(vanilla, 'index.ts') },
      {
        find: /^@opendata-ai\/openchart-vanilla\/sequence$/,
        replacement: resolve(vanilla, 'sequence/index.ts'),
      },
    ];
    await measure('source-engine-source', [...rawVanilla, ...engines.at(-1)[1]]);
    await compareVanilla(checkout, async (mode, alias) => {
      for (const [name, engine] of engines)
        await measure(mode + '-engine-' + name, [...alias, ...engine]);
    });
  } finally {
    process.chdir(studio);
    await rm(scratch, { recursive: true, force: true });
  }
}

console.log('vanilla_engine,closure,minified_bytes,gzip_bytes,chunks');
await measure('installed', []);
if (process.env.OPENCHART) await compareEngine(process.env.OPENCHART);
