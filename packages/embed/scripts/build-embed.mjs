// Standalone runtime and classic loader. Usage: build-embed.mjs <outDir>
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Builds the folder and returns the source files Vite read, for dev invalidation. */
export async function buildEmbed(outDir) {
  const output = path.resolve(outDir);
  const dependencies = new Set();
  await build({
    configFile: false,
    root,
    base: './',
    logLevel: 'warn',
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
  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    build: {
      outDir: output,
      emptyOutDir: false,
      minify: true,
      lib: {
        entry: path.join(root, 'src/loader.ts'),
        name: 'OpenStudioEmbed',
        formats: ['iife'],
        fileName: () => 'embed.js',
      },
    },
  });
  dependencies.add(path.join(root, 'src/loader.ts'));
  const vanilla = import.meta.resolve('@opendata-ai/openchart-vanilla');
  const styles = createRequire(vanilla).resolve('@opendata-ai/openchart-core/styles.css');
  dependencies.add(styles);
  await mkdir(path.join(output, 'runtime'), { recursive: true });
  await copyFile(styles, path.join(output, 'runtime/openchart.css'));
  const paths = async (directory) =>
    (
      await Promise.all(
        (
          await readdir(directory, { withFileTypes: true })
        ).map(async (entry) => {
          const file = path.join(directory, entry.name);
          return entry.isDirectory() ? paths(file) : [file];
        }),
      )
    ).flat();
  const hash = createHash('sha256');
  const files = [];
  for (const file of (await paths(output)).sort()) {
    const name = path.relative(output, file).split(path.sep).join('/');
    const bytes = await readFile(file);
    if (name.startsWith('runtime/')) hash.update(name).update('\0').update(bytes);
    files.push({ path: name, bytes: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length });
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
  return [...dependencies];
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  if (!process.argv[2]) throw new Error('Usage: build-embed.mjs <outDir>');
  await buildEmbed(process.argv[2]);
}
