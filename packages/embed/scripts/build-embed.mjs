// Standalone runtime and classic loader. Usage: build-embed.mjs <outDir>
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

async function buildRuntime(output) {
  const dependencies = new Set();
  await build({
    configFile: false,
    root,
    base: './',
    logLevel: 'warn',
    // Vite builds workers separately: keep them in the runtime folder the author downloads.
    worker: { rollupOptions: { output: { entryFileNames: 'runtime/[name]-[hash].js' } } },
    plugins: [
      {
        name: 'embed-inputs',
        buildEnd() {
          for (const id of this.getModuleIds()) {
            if (path.isAbsolute(id)) dependencies.add(id.split('?')[0]);
          }
        },
      },
    ],
    build: {
      outDir: output,
      emptyOutDir: true,
      minify: true,
      // The entry measured 723 kB before splitting reader and document parsing code.
      chunkSizeWarningLimit: 750,
      rollupOptions: {
        input: path.join(root, 'src/runtime.ts'),
        output: {
          entryFileNames: 'runtime/runtime.js',
          chunkFileNames: 'runtime/[name]-[hash].js',
          assetFileNames: 'runtime/[name]-[hash][extname]',
        },
      },
    },
  });
  return [...dependencies];
}

async function buildLoader(output) {
  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    build: {
      outDir: output,
      emptyOutDir: false,
      minify: true,
      lib: {
        // Vite requires a name for IIFE; this entry has no exports, so no global is emitted.
        name: 'OpenStudioEmbed',
        entry: path.join(root, 'src/embed.ts'),
        formats: ['iife'],
        fileName: () => 'embed.js',
      },
    },
  });
  return [path.join(root, 'src/embed.ts'), path.join(root, 'src/loader.ts')];
}

async function copyStyles(output) {
  const styles = fileURLToPath(import.meta.resolve('@opendata-ai/openchart-vanilla/styles.css'));
  await mkdir(path.join(output, 'runtime'), { recursive: true });
  await copyFile(styles, path.join(output, 'runtime/openchart.css'));
  return [styles];
}

async function writeManifest(output) {
  const entries = await readdir(output, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
  const hash = createHash('sha256');
  const files = [];
  for (const file of paths) {
    const name = path.relative(output, file).split(path.sep).join('/');
    const bytes = await readFile(file);
    if (name.startsWith('runtime/')) hash.update(name).update('\0').update(bytes);
    const sequenceOnly = /^runtime\/(sequence|controls)-[\w-]+\.js$/.test(name);
    files.push({
      path: name,
      ...(sequenceOnly ? { sequenceOnly: true } : {}),
      bytes: bytes.length,
      gzip: gzipSync(bytes, { level: 9 }).length,
    });
  }
  await writeFile(
    path.join(output, 'files.json'),
    `${JSON.stringify(
      {
        runtime: hash.digest('hex'),
        loader: 'embed.js',
        entry: 'runtime/runtime.js',
        styles: 'runtime/openchart.css',
        files,
      },
      null,
      2,
    )}\n`,
  );
}

/** Builds the folder and returns the source files Vite read, for dev invalidation. */
export async function buildEmbed(outDir) {
  const output = path.resolve(outDir);
  const dependencies = [
    ...(await buildRuntime(output)),
    ...(await buildLoader(output)),
    ...(await copyStyles(output)),
  ];
  await writeManifest(output);
  return dependencies;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  if (!process.argv[2]) throw new Error('Usage: build-embed.mjs <outDir>');
  await buildEmbed(process.argv[2]);
}
