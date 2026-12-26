/**
 * Bundles server entries the one way every build needs them. Run as a script, it writes minified
 * modules: `bun bundle.ts <outdir> <entry>...`, where one entry can be renamed as `<entry>=<name>`.
 */
import { basename, dirname, resolve } from 'node:path';
import type { BuildConfig, BunPlugin } from 'bun';

/**
 * Resolves the AWS packages as Bun does when it runs them from source. The browser condition below
 * would pick their browser entries, which can't read a container's, pod's or machine's role.
 */
const awsServerEntries: BunPlugin = {
  name: 'aws-server-entries',
  setup(build) {
    build.onResolve({ filter: /^@(aws-sdk|smithy)\// }, ({ path, importer }) => ({
      path: Bun.resolveSync(path, dirname(importer)),
    }));
  },
};

const SERVER_BUILD = {
  target: 'bun',
  minify: true,
  // Drawing charts needs the rasterizer entry that carries its WebAssembly inline.
  conditions: ['browser'],
  plugins: [awsServerEntries],
} satisfies Partial<BuildConfig>;

/**
 * Bundles one entry to `<outdir>/<name>.js`, with its fonts under `fonts/`.
 * @throws {AggregateError} When an import can't be resolved or a file can't be written.
 */
export async function bundleServer(entry: string, outdir: string, name: string): Promise<void> {
  await Bun.build({
    ...SERVER_BUILD,
    entrypoints: [entry],
    outdir,
    naming: { entry: `${name}.js`, asset: 'fonts/[name]-[hash].[ext]' },
  });
}

/**
 * Compiles one entry to a standalone executable that ignores config files where it is started.
 * @param target - A Bun compile target, such as `bun-linux-x64`.
 * @throws {AggregateError} When an import can't be resolved or a file can't be written.
 */
export async function compileServer(
  entry: string,
  outfile: string,
  target: Bun.Build.CompileTarget,
): Promise<void> {
  await Bun.build({
    ...SERVER_BUILD,
    entrypoints: [entry],
    compile: {
      target,
      outfile,
      autoloadDotenv: false,
      autoloadBunfig: false,
      autoloadTsconfig: false,
      autoloadPackageJson: false,
    },
  });
}

if (import.meta.main) {
  const [outdir, ...entries] = process.argv.slice(2);
  if (!outdir || entries.length === 0) {
    process.stderr.write('Use bundle.ts <outdir> <entry>[=<name>]...\n');
    process.exit(1);
  }
  for (const item of entries) {
    const [entry, name = basename(entry, '.ts')] = item.split('=');
    await bundleServer(resolve(entry), resolve(outdir), name);
  }
}
