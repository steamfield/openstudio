/**
 * Installs the `openstudio` command from this checkout:
 *
 *   bun run install:local [--dir <bin>]
 *
 * It compiles the binary and links it into `~/.local/bin`, or the folder `--dir` names, so a later
 * run only has to rebuild. It replaces its own earlier link, from any checkout, and nothing else.
 */
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdirSync, readlinkSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

/** Where `apps/api/scripts/build.ts --compile` leaves a binary, in any checkout. */
const BUILT_BINARY = /\/apps\/api\/dist\/openstudio-(?:darwin|linux)-(?:arm64|x64)$/;

/** The command can't be installed as asked. The message says what to do. */
export class InstallLocalError extends Error {
  override name = 'InstallLocalError';
}

/** What one install works with. */
export interface LocalInstall {
  /** The folder the command goes into, as an absolute path. Created when missing. */
  bin: string;
  /** The binary that `build` writes. */
  binary: string;
  /** The PATH variable, to say when a shell won't find the command. */
  path: string | undefined;
  build(): void;
  print(line: string): void;
}

/**
 * Reads the command's arguments.
 * @returns The folder to install into, as an absolute path.
 * @throws {InstallLocalError} When an argument is unknown or `--dir` names no folder.
 */
export function binFolder(argv: string[], home: string, cwd: string): string {
  try {
    const { dir } = parseArgs({ args: argv, options: { dir: { type: 'string' } } }).values;
    if (dir !== '') return resolve(cwd, dir ?? join(home, '.local/bin'));
  } catch (cause) {
    throw new InstallLocalError('Use bun run install:local [--dir <bin>].', { cause });
  }
  throw new InstallLocalError('Use bun run install:local [--dir <bin>].');
}

/**
 * Builds the binary, links it as `openstudio` and prints its version.
 * @throws {InstallLocalError} When something this script didn't make is already there.
 * @throws Errors from the build, the filesystem and running the binary.
 */
export function installLocal({ bin, binary, path, build, print }: LocalInstall): void {
  const command = join(bin, 'openstudio');
  // The build takes a while, so a refusal comes before it.
  refuseForeign(command);
  build();
  mkdirSync(bin, { recursive: true });
  replaceLink(command, binary);
  const version = execFileSync(command, ['--version'], { encoding: 'utf8' }).trim();
  print(`Installed openstudio ${version} at ${command}`);
  const onPath = (path ?? '').split(delimiter).some((folder) => folder && resolve(folder) === bin);
  if (!onPath) print(`${bin} isn't on your PATH. Add it so shells and agents can find openstudio.`);
}

function refuseForeign(command: string): void {
  const entry = lstatSync(command, { throwIfNoEntry: false });
  if (!entry) return;
  if (entry.isSymbolicLink() && BUILT_BINARY.test(readlinkSync(command))) return;
  throw new InstallLocalError(
    `${command} wasn't made by this script. Move it away, or choose another folder with --dir.`,
  );
}

/** Puts the new link in place in one step, so the command never goes missing. */
function replaceLink(command: string, binary: string): void {
  const staged = `${command}.${process.pid}`;
  symlinkSync(binary, staged);
  try {
    renameSync(staged, command);
  } finally {
    rmSync(staged, { force: true });
  }
}

if (import.meta.main) {
  const api = resolve(import.meta.dirname, '../apps/api');
  try {
    installLocal({
      bin: binFolder(process.argv.slice(2), homedir(), process.cwd()),
      binary: join(api, `dist/openstudio-${process.platform}-${process.arch}`),
      path: process.env.PATH,
      build: () => {
        execFileSync(process.execPath, [join(api, 'scripts/build.ts'), '--compile'], {
          stdio: 'inherit',
        });
      },
      print: console.log,
    });
  } catch (error) {
    if (!(error instanceof InstallLocalError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
