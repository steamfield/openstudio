/** The usage pages for `openstudio --help` and for the commands that have their own page. */
import { LOG_LEVELS } from '../logging';
import { LOCAL_OPTIONS } from './args';

/** Options that only development uses, left out of the local usage page. */
const INTERNAL_OPTIONS = ['dev-proxy'] as const;

type LocalOption = keyof typeof LOCAL_OPTIONS;
type PublicOption = Exclude<LocalOption, (typeof INTERNAL_OPTIONS)[number]>;

/** One line per public option; an option that takes a value names its placeholder. */
const OPTION_HELP: {
  [Name in PublicOption]: (typeof LOCAL_OPTIONS)[Name]['type'] extends 'string'
    ? { value: string; text: string }
    : { text: string };
} = {
  port: { value: '<port>', text: '1 to 65535, or auto to pick a free one (default 6170)' },
  'no-open': { text: 'Print the editor address without opening a browser' },
  token: { text: 'Require the printed token link in the editor and a bearer token on /mcp' },
  host: {
    value: '<address>',
    text: '127.0.0.1, or 0.0.0.0 inside the Docker image (default 127.0.0.1)',
  },
  'log-level': { value: '<level>', text: `${LOG_LEVELS.join(', ')} (default info)` },
  'log-mcp-args': { text: 'Log up to 4 KB of arguments per MCP call. May include private data' },
  'public-url': {
    value: '<url>',
    text: 'Set the HTTP or HTTPS origin. Enables token mode outside accounts mode',
  },
  'trust-proxy': { text: 'Trust forwarded headers from a proxy. Requires a public URL' },
};

const AGENT_GUIDE = 'https://studio.steamfield.io/docs/agents/connect-an-agent/';

/** Chooses the usage page for exactly `--help` or `<command> --help`, and nothing else. */
export function helpPage(argv: readonly string[]): string | undefined {
  if (argv.length === 1 && argv[0] === '--help') return commandsHelp();
  if (argv.length !== 2 || argv[1] !== '--help') return undefined;
  switch (argv[0]) {
    case 'local':
      return localHelp();
    case 'mcp':
      return mcpHelp();
    case 'init':
      return initHelp();
    case 'stop':
      return stopHelp();
    default:
      return undefined;
  }
}

/** The top-level page: every command and the flags that work without one. */
function commandsHelp(): string {
  return [
    'Usage: openstudio <command> [options]',
    '',
    'Commands',
    ...columns([
      ['local [folder]', 'Start the editor and MCP server for a chart folder'],
      ['init <folder>', "Set up a chart folder in a site's repository"],
      ['mcp <folder>', 'Serve a chart folder to an agent over stdio'],
      ['stop <folder>', "Stop a chart folder's server"],
      ['backup [folder]', 'Back up a chart folder into its backups folder'],
      ['restore <backup folder> <new folder>', 'Restore a backup into a new or empty folder'],
    ]),
    '',
    'Options',
    ...columns([
      [
        '--help',
        'Show this page. local, init, mcp and stop have their own, as in openstudio local --help',
      ],
      ['--version, -v', 'Print the version'],
    ]),
    '',
  ].join('\n');
}

/** The local command's page, with its options generated from LOCAL_OPTIONS. */
function localHelp(): string {
  return [
    'Usage: openstudio local [folder] [options]',
    '',
    'Starts the editor and MCP server for a chart folder. The folder defaults to',
    "~/OpenStudio and is created if it doesn't exist. A browser opens on the editor",
    'unless you pass --no-open.',
    '',
    'Options',
    ...columns(publicOptions().map(optionColumns)),
    '',
    "For a site's own tools",
    ...columns([
      ['--ensure', "Join the folder's server or start one in the background, then exit"],
      ['--json', 'With --ensure, print its url, pid, folder, version and started as JSON'],
    ]),
    '',
    'Examples',
    '  openstudio local ./example-charts --port 6170 --no-open',
    '  openstudio local ./example-charts --ensure --json',
    '',
    `Connect an agent: ${AGENT_GUIDE}`,
    '',
  ].join('\n');
}

function mcpHelp(): string {
  return [
    'Usage: openstudio mcp <folder>',
    '',
    'Serves a chart folder to an agent over stdio. An MCP client runs this command;',
    "openstudio init writes the client's entry. A relative folder starts at the git",
    'root of the checkout the agent works in, and needs an openstudio.json.',
    '',
    "The first tool call joins the folder's server or starts one in the background.",
    'A server started this way stops after 30 minutes without use.',
    '',
    'Example',
    '  openstudio mcp site/charts',
    '',
    `Connect an agent: ${AGENT_GUIDE}`,
    '',
  ].join('\n');
}

function initHelp(): string {
  return [
    'Usage: openstudio init <folder>',
    '',
    "Sets up a chart folder in a site's git repository. It creates the folder with",
    'openstudio.json and charts/, adds the openstudio server to the nearest .mcp.json',
    'and prints the command that does the same for Codex. Running it again changes',
    'nothing.',
    '',
    'Example',
    '  openstudio init site/charts',
    '',
  ].join('\n');
}

function stopHelp(): string {
  return [
    'Usage: openstudio stop <folder>',
    '',
    "Stops the folder's server, including one an agent started in the background.",
    "The charts stay in the folder, and an agent's next tool call starts a new server.",
    '',
    'Example',
    '  openstudio stop site/charts',
    '',
  ].join('\n');
}

/** The accepted options in LOCAL_OPTIONS order, without the internal ones. */
function publicOptions(): PublicOption[] {
  return Object.keys(LOCAL_OPTIONS).filter(isPublicOption);
}

function isPublicOption(name: string): name is PublicOption {
  return name in LOCAL_OPTIONS && !INTERNAL_OPTIONS.some((internal) => internal === name);
}

/** The flag with its value placeholder, and its description. */
function optionColumns(name: PublicOption): [string, string] {
  const help: { value?: string; text: string } = OPTION_HELP[name];
  return [help.value === undefined ? `--${name}` : `--${name} ${help.value}`, help.text];
}

/** Indents rows and pads the first column to the widest entry. */
function columns(rows: [string, string][]): string[] {
  const width = Math.max(...rows.map(([label]) => label.length));
  return rows.map(([label, text]) => `  ${label.padEnd(width)}  ${text}`);
}
