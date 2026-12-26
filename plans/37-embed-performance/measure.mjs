/** Size experiment only. Run from the OpenStudio root with Node and a frozen install. */
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { compareVanilla } from './vanilla.mjs';

const kinds = ['chart', 'table', 'map'];
const root = resolve('packages/embed');
const factory = resolve('packages/mount/src/probe.ts');
const runtime = resolve(root, 'src/runtime.ts');
const loader = resolve('packages/mount/src/load.ts');
const names = { chart: 'createChart', table: 'createTable', map: 'createGeoMap' };

async function measure(mode, kind, alias = []) {
  const single = ['factory', 'validate', 'legacy', 'sequence-check', 'prepare'].includes(mode);
  const input = single ? factory : runtime;
  const result = await build({
    root,
    configFile: false,
    resolve: { alias },
    base: './',
    logLevel: 'error',
    worker: { rollupOptions: { output: { entryFileNames: 'runtime/[name]-[hash].js' } } },
    plugins: [
      {
        name: 'measure-consumer',
        resolveId(id) {
          if (id === factory) return id;
        },
        transform(code, id) {
          if (mode.endsWith('family-plain') && id === runtime) {
            const start = code.indexOf('if (mounted.sequence) {');
            const end = code.indexOf('if (chart.getTheData)', start);
            if (start < 0 || end < 0) throw new Error('Sequence block moved');
            return code.slice(0, start) + code.slice(end);
          }
        },
        load(id) {
          if (id === factory) {
            const name = names[kind];
            const extra = {
              factory: '',
              validate: 'validateSpec',
              legacy: 'validateSpec,migrateSpecV8,migrateSpecV9',
              'sequence-check': 'validateSpec,migrateSpecV8,migrateSpecV9,validateSequence',
              prepare: 'validateSpec,migrateSpecV8,migrateSpecV9,validateSequence,prepareSequence',
            }[mode];
            return `import { ${name} } from '@opendata-ai/openchart-vanilla';
            import { ${extra} } from '@opendata-ai/openchart-engine';
            console.log(${name},${extra});`;
          }
          if (id === loader && mode.includes('family')) {
            return `export function loadRenderer() {
            return import('./${kind}').then(m => m.createRenderer);
          }`;
          }
        },
      },
    ],
    build: {
      write: false,
      minify: true,
      rollupOptions: {
        input,
        output: {
          entryFileNames: 'runtime/runtime.js',
          chunkFileNames: 'runtime/[name]-[hash].js',
          assetFileNames: 'runtime/[name]-[hash][extname]',
        },
      },
    },
  });
  const chunks = result.output.filter((file) => file.type === 'chunk');
  const roots = [input];
  if (!single) roots.push(resolve('packages/mount/src', kind + '.ts'));
  const reached = new Set();
  function visit(chunk) {
    if (!chunk) throw new Error('Missing JS chunk in ' + mode + ' ' + kind);
    if (reached.has(chunk)) return;
    reached.add(chunk);
    for (const file of chunk.imports) visit(chunks.find((c) => c.fileName === file));
  }
  for (const id of roots)
    visit(chunks.find((c) => c.facadeModuleId === id || Object.hasOwn(c.modules, id)));
  const sum = (list, bytes) => [...list].reduce((n, c) => n + bytes(c.code), 0);
  const zip = (text) => gzipSync(text, { level: 9 }).length;
  console.log(
    [
      mode,
      kind,
      sum(reached, Buffer.byteLength),
      sum(reached, zip),
      sum(chunks, zip),
      reached.size,
    ].join(','),
  );
}
console.log('build,kind,minified_bytes,gzip_bytes,all_js_chunks_gzip,initial_chunk_count');
for (const mode of [
  'factory',
  'validate',
  'legacy',
  'sequence-check',
  'prepare',
  'studio',
  'family',
  'family-plain',
])
  for (const kind of kinds) await measure(mode, kind);
if (process.env.OPENCHART)
  await compareVanilla(process.env.OPENCHART, async (mode, alias) => {
    for (const kind of kinds) {
      await measure(mode, kind, alias);
      await measure(mode + '-family-plain', kind, alias);
    }
  });
