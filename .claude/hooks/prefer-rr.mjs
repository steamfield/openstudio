#!/usr/bin/env node
/**
 * PreToolUse hook for Bash, in Claude Code and Codex: stops a full test suite from running on
 * this machine when rr can run it elsewhere, and names the command to use. A run that names a
 * test file is allowed. Without rr, in CI, or when rr lacks this repo's hosts, it allows
 * everything, and so does any failure of the hook itself.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RR_CONFIG = new URL('../../.rr.yaml', import.meta.url);

/** Options whose value is a separate word, so that word is not a test file. */
const VALUE_OPTIONS =
  /\s(?:--(?:reporter|project|config|shard|maxWorkers|workers|grep|testNamePattern)|-[cgtj])\s+(?:'[^']*'|"[^"]*"|[^-\s]\S*)/g;

/** Options that pick tests by name, which makes a run a small one. */
const NAME_FILTER = /\s(?:--grep|--testNamePattern|-[gt])[\s=]/;

/** Each full suite, and the rr command that runs the same checks. */
const SUITES = [
  { pattern: /^bun run gate$/, use: 'rr gate' },
  { pattern: /^(?:bun run test|(?:bunx |npx )?vitest(?: run)?)(?:\s+-\S*)*$/, use: 'rr gate' },
  { pattern: /^(?:bun run test:e2e|(?:bunx |npx )playwright test)(?:\s+-\S*)*$/, use: 'rr gate' },
  { pattern: /^bun run test:site$/, use: 'rr site' },
  { pattern: /^bun run test:server$/, use: 'rr test-server' },
  { pattern: /^(?:bash |\.\/)?scripts\/vitest-ci-shards\.sh$/, use: 'rr vitest-ci' },
];

/** The commands of a shell line. Separators inside quotes and heredoc bodies don't split it. */
function commandsOf(line) {
  const code = line.replace(
    /<<-?\s*(['"]?)([^\s'"<>;|&]+)\1([^\n]*)\n[\s\S]*?(?:\n\s*\2(?=\n|$)|$)/g,
    '$3',
  );
  const words = code.match(/\\[\s\S]|'[^']*'|"(?:\\[\s\S]|[^"\\])*"|&&|\|\||[;|\n]|[\s\S]/g) ?? [];
  const commands = [''];
  for (const word of words) {
    if (/^(?:&&|\|\||[;|\n])$/.test(word)) commands.push('');
    else commands[commands.length - 1] += word;
  }
  return commands;
}

/** The first full suite in a shell line, as what was typed and what to run instead, or null. */
export function fullSuite(line) {
  for (const command of commandsOf(line)) {
    const bare = command
      .replace(/^[\s({]+/, '')
      .replace(/[\s)}]+$/, '')
      .replace(/(?:\s*(?:\d*>>?\s*&?\S+|&))+\s*$/, '');
    const [assignments] = bare.match(/^(?:\w+=\S*\s+)*/);
    if (/\bOPENSTUDIO_LOCAL=1\b/.test(assignments)) continue;
    const typed = bare.slice(assignments.length).replace(/^(?:time\s+|timeout\s+\S+\s+)+/, '');
    if (NAME_FILTER.test(typed)) continue;
    const run = typed.replace(VALUE_OPTIONS, '').trim();
    const suite = SUITES.find(({ pattern }) => pattern.test(run));
    if (suite) return { typed, use: suite.use };
  }
  return null;
}

/** Whether rr is installed here and knows every host in `.rr.yaml`. */
function rrCanRun() {
  if (process.env.CI) return false;
  const wanted = readFileSync(RR_CONFIG, 'utf8').match(/^hosts:\s*\[([^\]]*)\]/m)?.[1] ?? '';
  const listed = spawnSync('rr', ['host', 'list'], { encoding: 'utf8', timeout: 5000 });
  if (listed.status !== 0) return false;
  const known = new Set(JSON.parse(listed.stdout).data.hosts.map(({ name }) => name));
  return wanted.split(',').every((name) => known.has(name.trim()));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const suite = fullSuite(JSON.parse(readFileSync(0, 'utf8')).tool_input?.command ?? '');
    if (suite && rrCanRun()) {
      console.error(
        `"${suite.typed}" is a full suite; run it on the rr hosts, not on this machine: ${suite.use}. For one test file, run rr run "bun install --frozen-lockfile && bun run test -- <path>", or name the file here. For a deliberate local run, prefix the command with OPENSTUDIO_LOCAL=1.`,
      );
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(`prefer-rr.mjs could not run; allowing this call. ${error}`);
  }
}
