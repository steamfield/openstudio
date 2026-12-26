/** `openstudio init`: what it writes into a site's repository, and what it refuses to touch. */
import { describe, expect, test } from 'bun:test';
import { execFile } from 'node:child_process';
import {
  chmod,
  mkdir,
  readdir,
  readFile,
  realpath,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { runInit } from '../../src/cli/init';
import { tempFolder } from '../helpers/temp-folder';

const NOT_INSTALLED =
  "openstudio isn't on your PATH, so an agent can't start it. To install it, run bun run install:local in a clone of OpenStudio.";

const NEW_MCP_FILE = `{
  "mcpServers": {
    "openstudio": {
      "command": "openstudio",
      "args": [
        "mcp",
        "site/charts"
      ]
    }
  }
}
`;

/** A git checkout holding `files`, at its real path. */
async function repository(files: Record<string, string> = {}): Promise<string> {
  const root = await realpath(tempFolder('openstudio-init-'));
  await mkdir(join(root, '.git'));
  await writeFiles(root, files);
  return root;
}

async function writeFiles(root: string, files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), text);
  }
}

/** Every file's text and every folder, by path. Links are not followed. */
async function contents(root: string): Promise<Record<string, string>> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const found: Record<string, string> = {};
  for (const entry of entries) {
    const path = join(entry.parentPath, entry.name);
    const name = path.slice(root.length + 1);
    if (name === '.git') continue;
    if (entry.isFile()) found[name] = await readFile(path, 'utf8');
    else found[name] = entry.isDirectory() ? '/' : '->';
  }
  return found;
}

/** A PATH folder that holds an executable `openstudio`. */
async function installedPath(): Promise<string> {
  const bin = tempFolder('openstudio-bin-');
  await writeFile(join(bin, 'openstudio'), '#!/bin/sh\n');
  await chmod(join(bin, 'openstudio'), 0o755);
  return bin;
}

async function init(cwd: string, folder: string, path?: string) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const status = await runInit(['init', folder], {
    cwd,
    path: path ?? (await installedPath()),
    stdout: (line) => stdout.push(line),
    stderr: (line) => stderr.push(line),
  });
  return { status, stdout, stderr };
}

/** Runs a command that must refuse, and checks that it left the repository as it was. */
async function refusal(root: string, folder: string) {
  const before = await contents(root);
  const { status, stdout, stderr } = await init(root, folder);
  expect({ status, stdout, after: await contents(root) }).toEqual({
    status: 1,
    stdout: [],
    after: before,
  });
  return stderr;
}

describe('a repository without charts', () => {
  test('gets the folder, its settings and an .mcp.json at the git root', async () => {
    const root = await repository();
    expect(await init(root, 'site/charts')).toEqual({
      status: 0,
      stdout: [
        'Created site/charts/',
        'Created site/charts/openstudio.json',
        'Created site/charts/charts/',
        'Created .mcp.json with the openstudio server',
        'For Codex, run: codex mcp add openstudio -- openstudio mcp site/charts',
      ],
      stderr: [],
    });
    expect(await contents(root)).toEqual({
      '.mcp.json': NEW_MCP_FILE,
      site: '/',
      'site/charts': '/',
      'site/charts/charts': '/',
      'site/charts/openstudio.json': '{}\n',
    });
  });

  test('a second run says so and writes no file', async () => {
    const root = await repository();
    await init(root, 'site/charts');
    const files = ['.mcp.json', 'site/charts/openstudio.json'];
    const stamps = () =>
      Promise.all(
        files.map(async (name) => {
          const { mtimeNs, ctimeNs, ino } = await stat(join(root, name), { bigint: true });
          return { name, mtimeNs, ctimeNs, ino, text: await readFile(join(root, name), 'utf8') };
        }),
      );
    const before = await stamps();
    expect(await init(root, 'site/charts')).toEqual({
      status: 0,
      stdout: ['Already set up.'],
      stderr: [],
    });
    expect(await stamps()).toEqual(before);
  });

  test('works through the installed command, from a subfolder', async () => {
    const root = await repository({ 'site/index.html': '' });
    const { stdout, stderr } = await promisify(execFile)(
      process.execPath,
      [resolve(import.meta.dirname, '../../src/bin.ts'), 'init', 'charts'],
      { cwd: join(root, 'site'), env: { ...process.env, PATH: await installedPath() } },
    );
    expect({ stdout: stdout.split('\n')[0], stderr }).toEqual({
      stdout: 'Created site/charts/',
      stderr: '',
    });
    expect(await readFile(join(root, '.mcp.json'), 'utf8')).toBe(NEW_MCP_FILE);
  });
});

test('a folder that has settings and charts keeps them', async () => {
  const files = { 'openstudio.json': '{"width":680}', 'charts/a.studio.json': '{}' };
  const root = await repository(files);
  expect((await init(root, '.')).stdout).toEqual([
    'Created .mcp.json with the openstudio server',
    'For Codex, run: codex mcp add openstudio -- openstudio mcp .',
  ]);
  expect(await contents(root)).toMatchObject(files);
});

test.each([
  ['spaces', 'my site/charts', 'my site/charts', "'my site/charts'"],
  ['a trailing slash', 'site/charts/', 'site/charts', 'site/charts'],
  ['a quote', "riley's charts", "riley's charts", "'riley'\\''s charts'"],
])(
  'a path with %s is named from the git root and quoted for the shell',
  async (_, typed, name, shell) => {
    const root = await repository();
    const { status, stdout } = await init(root, typed);
    expect({ status, codex: stdout.at(-1) }).toEqual({
      status: 0,
      codex: `For Codex, run: codex mcp add openstudio -- openstudio mcp ${shell}`,
    });
    const { mcpServers } = JSON.parse(await readFile(join(root, '.mcp.json'), 'utf8'));
    expect(mcpServers).toEqual({ openstudio: { command: 'openstudio', args: ['mcp', name] } });
    expect((await init(root, typed)).stdout).toEqual(['Already set up.']);
  },
);

describe('an existing .mcp.json', () => {
  test('gains the server and keeps everything else as written', async () => {
    const root = await repository({
      '.mcp.json': `{
\t"note": "a \\"}\\" in text",
\t"mcpServers": {
\t\t"zeta": { "command": "bunx", "args": ["-y", "zeta"] },
\t\t"7": { "url": "https://example.org/mcp" }
\t},
\t"after": [{ "mcpServers": {} }]
}`,
    });
    expect((await init(root, 'site/charts')).stdout).toContain(
      'Added the openstudio server to .mcp.json',
    );
    expect(await readFile(join(root, '.mcp.json'), 'utf8')).toBe(`{
\t"note": "a \\"}\\" in text",
\t"mcpServers": {
\t\t"zeta": { "command": "bunx", "args": ["-y", "zeta"] },
\t\t"7": { "url": "https://example.org/mcp" },
\t\t"openstudio": {
\t\t\t"command": "openstudio",
\t\t\t"args": [
\t\t\t\t"mcp",
\t\t\t\t"site/charts"
\t\t\t]
\t\t}
\t},
\t"after": [{ "mcpServers": {} }]
}`);
  });

  test.each([
    ['an empty server list', '{ "mcpServers": {} }', {}],
    ['no server list', '{"inputs":[]}', { inputs: [] }],
    [
      'Windows line endings and a byte order mark',
      '\uFEFF{\r\n  "inputs": []\r\n}\r\n',
      { inputs: [] },
    ],
  ])('with %s gains one', async (_, text, others) => {
    const root = await repository({ '.mcp.json': text });
    await init(root, 'charts');
    const written = await readFile(join(root, '.mcp.json'), 'utf8');
    expect(JSON.parse(written.replace('\uFEFF', ''))).toEqual({
      ...others,
      mcpServers: { openstudio: { command: 'openstudio', args: ['mcp', 'charts'] } },
    });
    expect(written.startsWith('\uFEFF')).toBe(text.startsWith('\uFEFF'));
    if (text.includes('\r\n')) expect(written.replaceAll('\r\n', '')).not.toContain('\n');
  });

  test('nearest the folder is the one used', async () => {
    const outer = '{"mcpServers":{}}';
    const root = await repository({ '.mcp.json': outer, 'site/.mcp.json': '{}' });
    expect((await init(root, 'site/charts')).stdout).toContain(
      'Added the openstudio server to site/.mcp.json',
    );
    expect(await readFile(join(root, '.mcp.json'), 'utf8')).toBe(outer);
    expect(JSON.parse(await readFile(join(root, 'site/.mcp.json'), 'utf8'))).toEqual({
      mcpServers: { openstudio: { command: 'openstudio', args: ['mcp', 'site/charts'] } },
    });
  });

  test('above the git root is left alone', async () => {
    const root = await repository({ '.mcp.json': '{}', 'inner/.git': 'gitdir: elsewhere' });
    await init(root, 'inner/charts');
    expect(await readFile(join(root, '.mcp.json'), 'utf8')).toBe('{}');
    expect(JSON.parse(await readFile(join(root, 'inner/.mcp.json'), 'utf8'))).toEqual({
      mcpServers: { openstudio: { command: 'openstudio', args: ['mcp', 'charts'] } },
    });
  });

  const entry = (server: object) => JSON.stringify({ mcpServers: { openstudio: server } });
  test.each([
    [
      'comments',
      '{\n  // servers\n  "mcpServers": {}\n}',
      ".mcp.json isn't valid JSON, which can't hold comments. Fix it first.",
    ],
    [
      'a list of servers',
      '{"mcpServers":[]}',
      '"mcpServers" in .mcp.json must be an object. Fix it first.',
    ],
    ['a list at the top', '[]', '.mcp.json must hold a JSON object. Fix it first.'],
    [
      'an openstudio server for another folder',
      entry({ command: 'openstudio', args: ['mcp', 'old/charts'] }),
      '.mcp.json already has an openstudio server for old/charts, not site/charts. Change or remove that entry, then run this again.',
    ],
    [
      'an openstudio server at an address, without showing its token',
      entry({ url: 'http://127.0.0.1:6170/mcp', headers: { Authorization: 'Bearer secret' } }),
      '.mcp.json already has an openstudio server for http://127.0.0.1:6170/mcp, not site/charts. Change or remove that entry, then run this again.',
    ],
  ])('with %s is refused before anything is created', async (_, text, sentence) => {
    const root = await repository({ '.mcp.json': text });
    expect(await refusal(root, 'site/charts')).toEqual([sentence]);
  });
});

describe('a folder it cannot use', () => {
  test('a file where the folder should be', async () => {
    const root = await repository({ charts: 'notes' });
    expect(await refusal(root, 'charts')).toEqual([
      `${root}/charts is a file. Choose a folder, or move the file.`,
    ]);
  });

  test('outside a git checkout', async () => {
    const root = await realpath(tempFolder('openstudio-init-'));
    expect(await refusal(root, 'charts')).toEqual([
      `${root}/charts isn't in a git checkout. Choose a folder in your site's repository.`,
    ]);
  });

  test('private files that a link puts outside the checkout', async () => {
    const root = await repository();
    const elsewhere = await realpath(tempFolder('openstudio-elsewhere-'));
    await mkdir(join(root, 'charts'));
    await symlink(elsewhere, join(root, 'charts/.openstudio'));
    expect(await refusal(root, 'charts')).toEqual([
      `${root}/charts/.openstudio is a link to ${elsewhere}, outside the git checkout ${root}. Use a path inside it.`,
    ]);
  });

  test.each(['a plain folder', 'another repository'])('a link that leaves for %s', async (kind) => {
    const root = await repository();
    const elsewhere = await realpath(tempFolder('openstudio-elsewhere-'));
    if (kind === 'another repository') await mkdir(join(elsewhere, '.git'));
    await symlink(elsewhere, join(root, 'site'));
    expect(await refusal(root, 'site/charts')).toEqual([
      `${root}/site/charts is a link to ${elsewhere}/charts, outside the git checkout ${root}. Use a path inside it.`,
    ]);
    expect(await contents(elsewhere)).toEqual({});
  });

  test('a link to something that is gone', async () => {
    const root = await repository();
    await symlink(join(root, 'gone'), join(root, 'charts'));
    expect(await refusal(root, 'charts')).toEqual([
      `${root}/charts is a link to something that isn't there. Fix or remove it.`,
    ]);
  });

  test.each([[['init']], [['init', '']], [['init', '--force']], [['init', 'a', 'b']]])(
    '%j shows how to use the command',
    async (argv) => {
      const stderr: string[] = [];
      const deps = {
        cwd: '/',
        path: '',
        stdout: () => {},
        stderr: (line: string) => stderr.push(line),
      };
      expect({ status: await runInit(argv, deps), stderr }).toEqual({
        status: 1,
        stderr: ['Use openstudio init <folder>.'],
      });
    },
  );
});

test('a checkout reached through a link is set up at its real place', async () => {
  const root = await repository();
  const links = await realpath(tempFolder('openstudio-links-'));
  await symlink(root, join(links, 'site'));
  expect((await init(links, 'site/charts')).status).toBe(0);
  expect(JSON.parse(await readFile(join(root, '.mcp.json'), 'utf8')).mcpServers).toEqual({
    openstudio: { command: 'openstudio', args: ['mcp', 'charts'] },
  });
});

test('without openstudio on the PATH it finishes and says how to install it', async () => {
  const root = await repository();
  const bin = tempFolder('openstudio-bin-');
  await writeFile(join(bin, 'openstudio'), 'not executable', { mode: 0o644 });
  const { status, stdout, stderr } = await init(root, 'site/charts', `${bin}:/nowhere`);
  expect({ status, last: stdout.at(-1), stderr }).toEqual({
    status: 0,
    last: 'For Codex, run: codex mcp add openstudio -- openstudio mcp site/charts',
    stderr: [NOT_INSTALLED],
  });
  expect(await readFile(join(root, '.mcp.json'), 'utf8')).toBe(NEW_MCP_FILE);
});
