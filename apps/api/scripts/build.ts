/** Bundle the npm entry and compile binaries with the editor embedded in memory. */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { FONT_FILES } from '@openstudio/fonts';

const api = resolve(import.meta.dirname, '..');
const root = resolve(api, '../..');
const dist = join(api, 'dist');
const web = join(root, 'apps/web/dist');
const targets = ['darwin-arm64', 'darwin-x64', 'linux-x64', 'linux-arm64'];
const args = process.argv.slice(2).filter((arg) => arg !== '--');
if (args.some((arg) => !['--compile', '--all', '--reuse-web'].includes(arg))) {
  process.stderr.write('Use build [--compile | --all] [--reuse-web].\n');
  process.exit(1);
}

async function command(args: string[], cwd = api): Promise<void> {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit' });
  await new Promise<void>((done, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) done();
      else reject(new Error(`bun ${args.join(' ')} failed (${signal ?? code}).`));
    });
  });
}

async function files(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const paths: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) paths.push(...(await files(path)));
    else if (entry.isFile()) paths.push(path);
    else throw new Error(`Editor asset is not a regular file: ${path}`);
  }
  return paths;
}

if (!args.includes('--reuse-web')) await command(['run', 'build'], root);
await mkdir(dist, { recursive: true });
const fontSource = `const fonts = [${(
  await Promise.all(
    FONT_FILES.map(async (face) => {
      const data = await readFile(
        new URL(import.meta.resolve(`@openstudio/fonts/files/${face.file}`)),
      );
      return `Uint8Array.from(atob(${JSON.stringify(data.toString('base64'))}), char => char.charCodeAt(0))`;
    }),
  )
).join(',')}];`;
const npmEntry = join(dist, '.npm-entry.ts');
await writeFile(
  npmEntry,
  [
    '#!/usr/bin/env bun',
    `import { run } from ${JSON.stringify(join(api, 'src/main.ts'))};`,
    fontSource,
    'await run(undefined, fonts);',
  ].join('\n'),
);
try {
  await command([
    'build',
    npmEntry,
    '--conditions=browser',
    '--target=bun',
    '--minify',
    `--outfile=${join(dist, 'main.js')}`,
  ]);
} finally {
  await rm(npmEntry, { force: true });
}
await chmod(join(dist, 'main.js'), 0o755);
await rm(join(dist, 'web'), { recursive: true, force: true });
await cp(web, join(dist, 'web'), { recursive: true });

// Publish from this directory so workspace dependencies and source scripts stay private.
const staging = join(dist, 'npm');
await rm(staging, { recursive: true, force: true });
await mkdir(staging);
const metadata = JSON.parse(await readFile(join(api, 'package.json'), 'utf8'));
await writeFile(
  join(staging, 'package.json'),
  `${JSON.stringify(
    {
      name: metadata.name,
      version: metadata.version,
      description: metadata.description,
      license: metadata.license,
      repository: metadata.repository,
      engines: metadata.engines,
      bin: { openstudio: 'main.js' },
      files: ['main.js', 'web', 'README.md'],
    },
    null,
    2,
  )}\n`,
);
await cp(join(api, 'README.md'), join(staging, 'README.md'));
await cp(join(dist, 'main.js'), join(staging, 'main.js'));
await cp(join(dist, 'web'), join(staging, 'web'), { recursive: true });

if (args.includes('--compile') || args.includes('--all')) {
  const generated = await mkdtemp(join(dist, '.embed-'));
  try {
    const paths = await files(join(dist, 'web'));
    const imports = paths.map(
      (path, i) => `import file${i} from ${JSON.stringify(path)} with { type: 'file' };`,
    );
    const entries = paths.map(
      (path, i) =>
        `[${JSON.stringify(`/${relative(join(dist, 'web'), path).split('\\').join('/')}`)}, readFileSync(file${i})]`,
    );
    const entry = join(generated, 'entry.ts');
    await writeFile(
      entry,
      [
        "import { readFileSync } from 'node:fs';",
        `import { run } from ${JSON.stringify(join(api, 'src/main.ts'))};`,
        ...imports,
        fontSource,
        `await run(new Map([${entries.join(',\n')}]), fonts);`,
      ].join('\n'),
    );
    const builds = args.includes('--all') ? targets : [`${process.platform}-${process.arch}`];
    const sums: string[] = [];
    for (const target of builds) {
      const name = `openstudio-${target}`;
      const outfile = join(dist, name);
      await command([
        'build',
        entry,
        '--compile',
        '--conditions=browser',
        `--target=bun-${target}`,
        '--minify',
        '--no-compile-autoload-dotenv',
        '--no-compile-autoload-bunfig',
        '--no-compile-autoload-tsconfig',
        '--no-compile-autoload-package-json',
        `--outfile=${outfile}`,
      ]);
      sums.push(
        `${createHash('sha256')
          .update(await readFile(outfile))
          .digest('hex')}  ${name}`,
      );
    }
    await writeFile(join(dist, 'SHA256SUMS'), `${sums.join('\n')}\n`);
  } finally {
    await rm(generated, { recursive: true, force: true });
  }
}
