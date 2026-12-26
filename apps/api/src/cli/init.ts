/**
 * `openstudio init <folder>`: sets a repository up so an agent can make charts in it. It creates
 * the chart folder and names it in the repository's `.mcp.json`, and refuses before writing
 * anything when either can't be done.
 */
import { constants } from 'node:fs';
import { access, lstat, mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { FOLDER_SETTINGS_FILE } from '@openstudio/library/folder-settings';
import { hasCode } from '../file-store/io';
import { UsageError } from './args';
import { folderFailure } from './folder-failure';
import type { LineOutput } from './line-output';

const SERVER_NAME = 'openstudio';
const SERVERS_KEY = 'mcpServers';
const MCP_FILE = '.mcp.json';
const NOT_INSTALLED =
  "openstudio isn't on your PATH, so an agent can't start it. To install it, run bun run install:local in a clone of OpenStudio.";

/** What the command needs from the process. */
export interface InitDeps extends LineOutput {
  cwd: string;
  /** The PATH variable, to say when an agent won't find `openstudio`. */
  path: string | undefined;
}

/** The chart folder and the git checkout it belongs to, as real paths. */
interface ChartFolder {
  root: string;
  path: string;
  /** The folder relative to the git root, which is how `.mcp.json` names it. */
  name: string;
}

/** Creates the folder and its `.mcp.json` entry, or says what stands in the way. Returns the exit status. */
export async function runInit(argv: string[], deps: InitDeps): Promise<number> {
  try {
    const typed = folderArgument(argv);
    const target = resolve(deps.cwd, typed);
    const { name, changes } = await setUp(target).catch((error: unknown) =>
      folderFailure(target, error),
    );
    if (changes.length === 0) deps.stdout('Already set up.');
    else {
      for (const change of changes) deps.stdout(change);
      deps.stdout(`For Codex, run: codex mcp add ${SERVER_NAME} -- openstudio mcp ${quoted(name)}`);
    }
    if (!(await isOnPath('openstudio', deps.path))) deps.stderr(NOT_INSTALLED);
    return 0;
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    deps.stderr(error.message);
    return 1;
  }
}

function folderArgument(argv: string[]): string {
  const [, folder] = argv;
  if (argv.length !== 2 || !folder || folder.startsWith('-'))
    throw new UsageError('Use openstudio init <folder>.');
  return folder;
}

/** Makes every missing piece and returns a line for each. All refusals come before the first write. */
async function setUp(target: string): Promise<{ name: string; changes: string[] }> {
  const folder = await locate(target);
  const { root, path, name } = folder;
  const settings = await insideCheckout(root, join(path, FOLDER_SETTINGS_FILE));
  const charts = await insideCheckout(root, join(path, 'charts'));
  await refuseFile(charts);
  // The server keeps its logs, lock and records here, and a cloned repository can carry a link.
  await insideCheckout(root, join(path, '.openstudio'));
  const mcpFile = await insideCheckout(root, await nearestMcpFile(folder));
  const mcpText = (await exists(mcpFile)) ? await readFile(mcpFile, 'utf8') : null;
  const mcpName = relative(root, mcpFile);
  const connected = withServer(mcpText ?? '{}\n', folder, mcpName);

  const changes: string[] = [];
  if (!(await exists(path))) {
    await mkdir(path, { recursive: true });
    changes.push(`Created ${name}/`);
  }
  if (!(await exists(settings))) {
    await writeFile(settings, '{}\n', { flag: 'wx' });
    changes.push(`Created ${relative(root, settings)}`);
  }
  if (!(await exists(charts))) {
    await mkdir(charts);
    changes.push(`Created ${relative(root, charts)}/`);
  }
  if (connected !== null) {
    await writeFile(mcpFile, connected);
    changes.push(
      mcpText === null
        ? `Created ${mcpName} with the ${SERVER_NAME} server`
        : `Added the ${SERVER_NAME} server to ${mcpName}`,
    );
  }
  return { name, changes };
}

/** @throws {UsageError} When the folder is a file, isn't in a git checkout, or a link takes it out of one. */
async function locate(target: string): Promise<ChartFolder> {
  const path = await realLocation(target);
  await refuseFile(path);
  const root = (await checkoutRoot(target)) ?? (await checkoutRoot(path));
  if (root === undefined)
    throw new UsageError(
      `${target} isn't in a git checkout. Choose a folder in your site's repository.`,
    );
  await insideCheckout(root, target);
  return { root, path, name: relative(root, path) || '.' };
}

/**
 * Finds the checkout a path is written in. A checkout reached through a link counts only when no
 * other checkout holds that link, so a link from one repository into another is seen as leaving it.
 */
async function checkoutRoot(path: string): Promise<string | undefined> {
  let root: string | undefined;
  let throughLink = false;
  for (const folder of upward(path)) {
    if ((root === undefined || throughLink) && (await exists(join(folder, '.git')))) {
      root = folder;
      throughLink = false;
    }
    if (await isLink(folder)) throughLink = true;
  }
  return root === undefined ? undefined : realpath(root);
}

async function nearestMcpFile({ root, path }: ChartFolder): Promise<string> {
  for (const folder of upward(path)) {
    const file = join(folder, MCP_FILE);
    if (folder === root || (await exists(file))) return file;
  }
  return join(root, MCP_FILE);
}

/** The folder itself, then each one above it up to the filesystem root. */
function upward(path: string): string[] {
  const parent = dirname(path);
  return parent === path ? [path] : [path, ...upward(parent)];
}

/** Resolves links in a path whose last parts may not exist yet. */
async function realLocation(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    if (!hasCode(error, 'ENOENT')) throw error;
    if (await isLink(path))
      throw new UsageError(`${path} is a link to something that isn't there. Fix or remove it.`, {
        cause: error,
      });
    return join(await realLocation(dirname(path)), basename(path));
  }
}

/** @throws {UsageError} When following links from `path` leaves the checkout. */
async function insideCheckout(root: string, path: string): Promise<string> {
  const real = await realLocation(path);
  const local = relative(root, real);
  if (local === '..' || local.startsWith(`..${sep}`) || isAbsolute(local))
    throw new UsageError(
      `${path} is a link to ${real}, outside the git checkout ${root}. Use a path inside it.`,
    );
  return real;
}

async function refuseFile(path: string): Promise<void> {
  if ((await exists(path)) && !(await stat(path)).isDirectory())
    throw new UsageError(`${path} is a file. Choose a folder, or move the file.`);
}

async function exists(path: string): Promise<boolean> {
  return (await entryAt(path)) !== null;
}

async function isLink(path: string): Promise<boolean> {
  return (await entryAt(path))?.isSymbolicLink() ?? false;
}

async function entryAt(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (hasCode(error, 'ENOENT') || hasCode(error, 'ENOTDIR')) return null;
    throw error;
  }
}

/**
 * Adds the folder's server to the text of an `.mcp.json`, or returns null when it is there already.
 * The rest of the text stays as it was written.
 * @throws {UsageError} When the text can't be read, or its `openstudio` server is for something else.
 */
function withServer(text: string, { root, path, name }: ChartFolder, file: string): string | null {
  const servers = mcpServers(text, file);
  const current = servers?.[SERVER_NAME];
  if (current !== undefined) {
    const served = servedFolder(current);
    if (served !== undefined && resolve(root, served) === path) return null;
    throw new UsageError(
      `${file} already has an ${SERVER_NAME} server for ${served ?? otherTarget(current)}, not ${name}. Change or remove that entry, then run this again.`,
    );
  }
  const server = { command: 'openstudio', args: ['mcp', name] };
  return servers === undefined
    ? withMember(text, 1, SERVERS_KEY, { [SERVER_NAME]: server })
    : withMember(text, 2, SERVER_NAME, server);
}

function mcpServers(text: string, file: string): Record<string, unknown> | undefined {
  let config: unknown;
  try {
    config = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (cause) {
    throw new UsageError(`${file} isn't valid JSON, which can't hold comments. Fix it first.`, {
      cause,
    });
  }
  if (!isPlainObject(config))
    throw new UsageError(`${file} must hold a JSON object. Fix it first.`);
  const servers = config[SERVERS_KEY];
  if (servers !== undefined && !isPlainObject(servers))
    throw new UsageError(`"${SERVERS_KEY}" in ${file} must be an object. Fix it first.`);
  return servers;
}

/** The folder a server entry passes to `openstudio mcp`, or undefined when it runs something else. */
function servedFolder(server: unknown): string | undefined {
  if (!isPlainObject(server) || !Array.isArray(server.args)) return undefined;
  const command = server.args.indexOf('mcp');
  const folder: unknown = command < 0 ? undefined : server.args[command + 1];
  return typeof folder === 'string' ? folder : undefined;
}

/** Names what else an entry points at. Its other fields can hold tokens, so they are never shown. */
function otherTarget(server: unknown): string {
  const target = isPlainObject(server) ? (server.url ?? server.command) : undefined;
  return typeof target === 'string' ? target : 'something else';
}

/**
 * Writes a member at the end of the top-level object, or of its `mcpServers` object, in the file's
 * own indentation. Rewriting the whole file from its parsed value would reflow other servers.
 * @param depth - 1 for the top-level object, 2 for `mcpServers`.
 */
function withMember(text: string, depth: 1 | 2, key: string, value: unknown): string {
  const end = closingBrace(text, depth);
  const indent = /^[ \t]+(?=")/m.exec(text)?.[0] ?? '  ';
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const before = text.slice(0, end).trimEnd();
  const member = `${JSON.stringify(key)}: ${JSON.stringify(value, null, indent)}`
    .split('\n')
    .map((line) => `${newline}${indent.repeat(depth)}${line}`)
    .join('');
  const comma = before.endsWith('{') ? '' : ',';
  return `${before}${comma}${member}${newline}${indent.repeat(depth - 1)}${text.slice(end)}`;
}

/** Where the object at `depth` closes in valid JSON. At depth 2 only the `mcpServers` object counts. */
function closingBrace(text: string, depth: 1 | 2): number {
  let level = 0;
  let key = '';
  let end = -1;
  let wanted = depth === 1;
  for (const { 0: token, index } of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]]/g)) {
    if (token.startsWith('"')) key = token;
    else if (token === '{' || token === '[') {
      level += 1;
      if (depth === 2 && level === 2) wanted = JSON.parse(key) === SERVERS_KEY;
    } else {
      if (level === depth && wanted) end = index;
      level -= 1;
    }
  }
  return end;
}

/** Quotes a path for a POSIX shell when it holds anything the shell would read. */
function quoted(path: string): string {
  return /^[\w./-]+$/.test(path) ? path : `'${path.replaceAll("'", "'\\''")}'`;
}

async function isOnPath(command: string, path = ''): Promise<boolean> {
  for (const folder of path.split(delimiter).filter(Boolean)) {
    const file = join(folder, command);
    try {
      await access(file, constants.X_OK);
      if ((await stat(file)).isFile()) return true;
    } catch {
      // Whatever keeps this entry from running, the shell moves on to the next folder too.
    }
  }
  return false;
}
