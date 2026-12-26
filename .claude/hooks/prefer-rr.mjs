#!/usr/bin/env node
/**
 * PreToolUse hook for Bash, in Claude Code and Codex: stops a full test suite from running on
 * this machine when rr can run it elsewhere, and names the command to use. A run that names a
 * test file or a small project is allowed. Without rr, in CI, or when rr lacks this repo's
 * hosts, it allows everything, and so does any failure of the hook itself.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

const RR_CONFIG = new URL('../../.rr.yaml', import.meta.url);

/** Options of Vitest, Playwright and Bun's test runner whose value is the next word. */
const VALUE_OPTIONS = new Set(
  `-c --config -r --root --dir --reporter --outputFile --output --project --shard --bail --retry
  --retries --pool --environment --maxWorkers --minWorkers --workers -j --maxConcurrency
  --testTimeout --hookTimeout --teardownTimeout --slowTestThreshold --timeout --global-timeout
  --max-failures --repeat-each --trace --browser --tsconfig --ui-host --ui-port
  --preload --rerun-each --seed --coverage-reporter --coverage-dir --max-concurrency
  --path-ignore-patterns --exclude --mode`.split(/\s+/),
);

/** Options that pick a few tests, or run none. */
const SMALL_RUN = new Set(
  `-t --testNamePattern --test-name-pattern -g --grep --changed --only-changed --last-failed
  --list -h --help -v -V --version`.split(/\s+/),
);

const VITEST = {
  use: 'rr gate',
  file: 'bun run test -- <path>',
  config: 'vitest.config.ts',
  everything: ['.', 'apps', 'packages', 'apps/web', 'apps/web/src'],
  bigProjects: ['web-browser'],
};
const PLAYWRIGHT = {
  use: 'rr gate',
  file: 'bunx playwright test <path>',
  config: 'playwright.config.ts',
  everything: ['.', 'e2e'],
  bigProjects: ['studio-desktop', 'local-desktop'],
};
const SERVER = {
  use: 'rr test-server',
  file: 'bun test <path>',
  everything: ['.', 'apps/api', 'apps/api/tests'],
};

/** The root package.json scripts that are suites. A suite without `everything` can't be narrowed. */
const SCRIPTS = {
  gate: { use: 'rr gate', file: VITEST.file },
  test: VITEST,
  'test:e2e': PLAYWRIGHT,
  'test:server': SERVER,
  'test:site': { use: 'rr site', file: 'bun test <path>' },
};

/**
 * The commands of a shell line, each as its words with the quotes removed. Redirects, comments
 * and heredoc bodies are left out. A parenthesis is a command of its own, since a `cd` inside a
 * pair ends with it.
 */
function commandsOf(line) {
  const code = line.replace(
    /(?<!<)<<-?\s*(['"]?)([^\s'"<>;|&]+)\1([^\n]*)\n[\s\S]*?(?:\n\s*\2(?=\n|$)|$)/g,
    '$3',
  );
  const commands = [[]];
  let word = null;
  const endWord = () => {
    if (word !== null) commands.at(-1).push(word);
    word = null;
  };
  const token =
    /(?<skip>\\\n|\d*(?:&>>?|>>?&?|<<<|<&?)\s*(?:'[^']*'|"(?:\\[\s\S]|[^"\\])*"|[^\s;&|()<>])*)|(?<comment>(?<![^\s;&|(])#[^\n]*)|(?<end>&&|\|\||\|&|[;|&\n()])|(?<space>\s+)|\\(?<escaped>[\s\S])|'(?<single>[^']*)'|"(?<double>(?:\\[\s\S]|[^"\\])*)"|(?<plain>[\s\S])/g;
  for (const { groups } of code.matchAll(token)) {
    if (groups.skip || groups.comment) continue;
    if (groups.end) {
      endWord();
      if (/[()]/.test(groups.end)) commands.push([groups.end]);
      commands.push([]);
    } else if (groups.space) endWord();
    else word = (word ?? '') + (groups.escaped ?? groups.single ?? groups.double ?? groups.plain);
  }
  endWord();
  return commands;
}

/** A command without the words that only wrap it, or null when it is marked as a local run. */
function unwrap(words) {
  const rest = [...words];
  for (;;) {
    if (/^\w+=/.test(rest[0])) {
      if (rest.shift() === 'OPENSTUDIO_LOCAL=1') return null;
    } else if (/^(?:time|nohup|env|command|exec|caffeinate|then|do|else|if|while|!|\{)$/.test(rest[0])) {
      rest.shift();
    } else if (rest[0] === 'timeout') {
      rest.shift();
      while (rest[0]?.startsWith('-')) if (/^-[ks]$/.test(rest.shift())) rest.shift();
      rest.shift();
    } else return rest;
  }
}

/** The suite a command starts and its arguments, for a command run in package `dir` of this repo. */
function startedSuite([program, ...rest], dir) {
  const args = rest.filter((arg) => arg !== '--bun' && arg !== '--silent' && arg !== '--');
  if (/^(?:npx|bunx)$/.test(program)) return startedSuite(args, dir);
  if (/(?:^|\/)vitest$/.test(program) && /^(?:apps\/web)?$/.test(dir)) {
    return { suite: VITEST, args: args[0] === 'run' ? args.slice(1) : args };
  }
  if (/(?:^|\/)playwright$/.test(program) && args[0] === 'test' && dir === '') {
    return { suite: PLAYWRIGHT, args: args.slice(1) };
  }
  if (program === 'bash' || program?.endsWith('vitest-ci-shards.sh')) {
    const script = program === 'bash' ? args[0] : program;
    if (!/^(?:\.\/)?scripts\/vitest-ci-shards\.sh$/.test(script) || dir !== '') return null;
    return { suite: { use: 'rr vitest-ci', file: VITEST.file }, args: [] };
  }
  if (!/^(?:bun|npm|pnpm|yarn)$/.test(program)) return null;
  if (args[0] === 'x' || args[0] === 'exec') return startedSuite(args.slice(1), dir);
  if (program === 'bun' && args[0] === 'test') {
    // Without a path in the root, Bun runs every test file in the repo, Vitest's included.
    const inServer = dir === 'apps/api' || args.some((arg) => /^(?:\.\/)?apps\/api/.test(arg));
    return dir === '' || inServer ? { suite: SERVER, args: args.slice(1) } : null;
  }
  const [name, ...scriptArgs] = args[0] === 'run' ? args.slice(1) : args;
  if (dir === 'apps/api' && name === 'test') return { suite: SERVER, args: scriptArgs };
  if (dir !== '' || !Object.hasOwn(SCRIPTS, name)) return null;
  return { suite: SCRIPTS[name], args: scriptArgs };
}

/** Whether the arguments, given in package `dir`, leave most of the suite to run. */
function runsMostOf(suite, args, dir) {
  if (!suite.everything) return true;
  const projects = [];
  for (let i = 0; i < args.length; i++) {
    const [option, attached] = args[i].split(/=(.*)/s);
    if (!option.startsWith('-')) {
      if (!suite.everything.includes(join(dir, option).replace(/\/$/, ''))) return false;
      continue;
    }
    if (SMALL_RUN.has(option)) return false;
    const value = attached ?? (VALUE_OPTIONS.has(option) ? args[++i] : undefined);
    if (option === '--project') projects.push(value);
    if (/^(?:-c|--config)$/.test(option) && value?.replace(/^\.\//, '') !== suite.config) return false;
  }
  return projects.length === 0 || projects.some((name) => suite.bigProjects?.includes(name));
}

/** The nearest folder at or above `dir` that holds `file`, or null. */
function nearest(dir, file) {
  for (let folder = dir; ; folder = dirname(folder)) {
    if (existsSync(join(folder, file))) return folder;
    if (folder === dirname(folder)) return null;
  }
}

/** The root of the checkout of this repo that `dir` is in, or null outside one. */
const repoRoot = (dir) => nearest(dir, '.claude/hooks/prefer-rr.mjs');

/** The first full suite a shell line starts, as what was typed and what to run instead, or null. */
function fullSuite(line, startDir) {
  let dir = startDir;
  const outer = [];
  const known = line.replace(
    /\$\(git rev-parse --show-toplevel\)|\$CLAUDE_PROJECT_DIR\b|\$\{CLAUDE_PROJECT_DIR\}/g,
    (text) => repoRoot(startDir) ?? text,
  );
  for (const words of commandsOf(known)) {
    if (words[0] === '(') outer.push(dir);
    if (words[0] === ')') dir = outer.pop() ?? dir;
    const command = unwrap(words);
    if (!command?.length) continue;
    if (command[0] === 'cd') {
      const target = (command[1] ?? '~').replace(/^~(?=\/|$)/, homedir());
      if (/[$`]|^-$/.test(target)) return null; // There is no telling where the rest runs.
      dir = resolve(dir, target);
      continue;
    }
    const code = /^(?:ba|z)?sh$/.test(command[0]) && command.findIndex((word) => /^-\w*c$/.test(word));
    if (code > 0) {
      const inner = fullSuite(command[code + 1] ?? '', dir);
      if (inner) return inner;
      continue;
    }
    const root = repoRoot(dir);
    if (root === null) continue;
    // Bun and npm run the scripts of the nearest package.json.
    const place = relative(root, nearest(dir, 'package.json') ?? root);
    const started = startedSuite(command, place);
    if (started && runsMostOf(started.suite, started.args, place)) {
      return { typed: command.join(' '), ...started.suite };
    }
  }
  return null;
}

/** Whether rr is installed here and knows every host in `.rr.yaml`. @throws When rr itself fails. */
function rrCanRun() {
  if (process.env.CI) return false;
  const wanted = readFileSync(RR_CONFIG, 'utf8').match(/^hosts:\s*\[([^\]]*)\]/m)?.[1] ?? '';
  const listed = spawnSync('rr', ['host', 'list'], { encoding: 'utf8', timeout: 5000 });
  if (listed.error?.code === 'ENOENT') return false;
  if (listed.error) throw listed.error;
  if (listed.status !== 0) throw new Error(`rr host list exited with ${listed.status}: ${listed.stderr.trim()}`);
  const known = new Set(JSON.parse(listed.stdout).data.hosts.map(({ name }) => name));
  return wanted.split(',').every((name) => known.has(name.trim()));
}

try {
  const { tool_input: input, cwd } = JSON.parse(readFileSync(0, 'utf8'));
  const suite = fullSuite(input?.command ?? '', cwd ?? process.cwd());
  if (suite && rrCanRun()) {
    console.error(
      `"${suite.typed}" is a full suite; run it on the rr hosts, not on this machine: ${suite.use}. One test file may run here: ${suite.file}. For a deliberate local run, prefix the command with OPENSTUDIO_LOCAL=1.`,
    );
    process.exitCode = 2;
  }
} catch (error) {
  console.error(`prefer-rr.mjs could not run; allowing this call. ${error}`);
}
