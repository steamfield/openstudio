/** Browser-side helpers backed by Vitest's typed Node commands. */
import type { ServerTag } from '@openstudio/library/location';
import { onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';

type LocalTag = ServerTag & { port: number };

declare module 'vitest/browser' {
  interface BrowserCommands {
    localMcp(token: string, name: string, args: Record<string, unknown>): Promise<unknown>;
    localStart(): Promise<LocalTag>;
    localDispose(token: string): Promise<void>;
    localStop(token: string): Promise<void>;
    localRestart(token: string): Promise<void>;
    localBlockWrites(token: string, blocked: boolean): Promise<void>;
    localRead(token: string, path: string): Promise<string>;
    localWrite(token: string, path: string, text: string): Promise<void>;
    localLink(token: string, target: string, path: string): Promise<void>;
    localCharts(token: string): Promise<string[]>;
  }
}

export async function localServer() {
  const tag = await commands.localStart();
  const meta = document.createElement('meta');
  meta.name = 'openstudio-server';
  meta.content = JSON.stringify({ token: tag.token, folder: tag.folder, version: tag.version });
  onTestFinished(async () => {
    meta.remove();
    await commands.localDispose(tag.token);
  });
  document.head.append(meta);
  return {
    ...tag,
    mcp: (name: string, args: Record<string, unknown>) => commands.localMcp(tag.token, name, args),
    async blockWrites() {
      onTestFinished(() => commands.localBlockWrites(tag.token, false));
      await commands.localBlockWrites(tag.token, true);
    },
    readFile: (path: string) => commands.localRead(tag.token, path),
    writeFile: (path: string, text: string) => commands.localWrite(tag.token, path, text),
    link: (target: string, path: string) => commands.localLink(tag.token, target, path),
    listCharts: () => commands.localCharts(tag.token),
    stop: () => commands.localStop(tag.token),
    restart: () => commands.localRestart(tag.token),
    request: (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set('X-OpenStudio-Token', tag.token);
      return fetch(`/_studio/v1${path}`, { ...init, headers });
    },
  };
}
