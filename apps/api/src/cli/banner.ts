/** Builds startup messages and editor addresses for each server mode. */
import { join } from 'node:path';
import type { Site } from '../public-url';

/** Builds the complete startup message for the selected mode and token source. */
export function startLines(args: {
  version: string;
  folder: string;
  charts: number;
  settingsProblem?: string | null;
  port: number;
  token?: string;
  folderLabel?: string;
  docker?: boolean;
  site?: Site;
  tokenSource?: 'env' | 'file';
  accounts?: { setupCode: string | null; members: number; admins: number };
}): string[] {
  if (args.accounts && args.site) return accountsStartLines(args, args.site, args.accounts);
  const lines = args.site ? publicStartLines(args, args.site) : localStartLines(args);
  if (args.settingsProblem) lines.splice(2, 0, `Folder settings: ${args.settingsProblem}`);
  return lines;
}

/** Builds local startup lines for the selected token source and container settings. */
function localStartLines(args: Parameters<typeof startLines>[0]): string[] {
  const editorToken = args.tokenSource === 'env' ? undefined : args.token;
  const bearer = args.tokenSource === 'env' ? '$OPENSTUDIO_TOKEN' : args.token;
  const containerNote = args.docker ? ' (container port; use the host port you mapped)' : '';
  return [
    `OpenStudio ${args.version}, local mode`,
    `Charts   ${join(args.folderLabel ?? args.folder, 'charts')} (${args.charts} ${args.charts === 1 ? 'chart' : 'charts'})`,
    `Editor   ${editorUrl(args.port, editorToken)}${args.token ? containerNote : ''}`,
    ...(args.tokenSource === 'env'
      ? [`Sign in  http://127.0.0.1:${args.port}/?token=<OPENSTUDIO_TOKEN>${containerNote}`]
      : []),
    ...(args.docker && !args.token
      ? ['MCP needs --token in Docker.']
      : [
          `MCP      http://127.0.0.1:${args.port}/mcp`,
          `claude mcp add --transport http openstudio http://127.0.0.1:${args.port}/mcp${args.token ? ` --header "Authorization: Bearer ${bearer}"` : ''}`,
        ]),
    `Logs     ${join(args.docker ? (args.folderLabel ?? args.folder) : args.folder, '.openstudio/logs')}`,
    args.docker
      ? `The container listens on all its interfaces. A -p 127.0.0.1:<host-port>:${args.port} mapping keeps it on this computer. Press Ctrl+C to stop.`
      : 'Only this computer can connect. Press Ctrl+C to stop.',
  ];
}

/** Builds public startup lines without exposing a token supplied through the environment. */
function publicStartLines(args: Parameters<typeof startLines>[0], site: Site): string[] {
  const bearer = args.tokenSource === 'env' ? '$OPENSTUDIO_TOKEN' : args.token;
  return [
    `OpenStudio ${args.version}, public mode`,
    `Charts   ${join(args.folderLabel ?? args.folder, 'charts')} (${args.charts} ${args.charts === 1 ? 'chart' : 'charts'})`,
    `Editor   ${editorUrl(args.port, undefined, site)}`,
    `Sign in  ${args.tokenSource === 'env' ? 'with the token in OPENSTUDIO_TOKEN' : editorUrl(args.port, args.token, site)}`,
    `MCP      ${site.origin}/mcp`,
    `claude mcp add --transport http openstudio ${site.origin}/mcp --header "Authorization: Bearer ${bearer}"`,
    `Logs     ${join(args.docker ? (args.folderLabel ?? args.folder) : args.folder, '.openstudio/logs')}`,
    ...(site.secure && !site.trustProxy
      ? [
          "The sign-in cookie needs HTTPS. Put a TLS proxy in front, such as the compose file's proxy profile, and set OPENSTUDIO_TRUST_PROXY=1.",
        ]
      : []),
    'Anyone with the token can use this server. Press Ctrl+C to stop.',
  ];
}

/** Builds accounts startup lines with setup instructions or the member summary. */
function accountsStartLines(
  args: Parameters<typeof startLines>[0],
  site: Site,
  accounts: NonNullable<Parameters<typeof startLines>[0]['accounts']>,
): string[] {
  const code = accounts.setupCode;
  return [
    `OpenStudio ${args.version}, accounts mode`,
    `Charts   ${join(args.folderLabel ?? args.folder, 'charts')} (${args.charts} ${args.charts === 1 ? 'chart' : 'charts'})`,
    `Editor   ${site.origin}/`,
    ...(code === null
      ? [`Members  ${accounts.members} (${accounts.admins} admins)`]
      : [
          `Set up   ${site.origin}/setup with code ${code.match(/.{1,8}/g)?.join('-')}`,
          'The code is also in .openstudio/setup-code.',
        ]),
    `MCP      ${site.origin}/mcp`,
    'Each member creates an agent token from the account menu.',
    `Logs     ${join(args.docker ? (args.folderLabel ?? args.folder) : args.folder, '.openstudio/logs')}`,
    ...(site.secure && !site.trustProxy
      ? [
          "The sign-in cookie needs HTTPS. Put a TLS proxy in front, such as the compose file's proxy profile, and set OPENSTUDIO_TRUST_PROXY=1.",
        ]
      : []),
    'Press Ctrl+C to stop.',
  ];
}

/** Builds an editor address, optionally carrying the folder token for sign-in. */
export function editorUrl(port: number, token?: string, site?: Site): string {
  return `${site?.origin ?? `http://127.0.0.1:${port}`}/${token === undefined ? '' : `?token=${encodeURIComponent(token)}`}`;
}
