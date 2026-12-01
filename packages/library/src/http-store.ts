import type { ChartStore } from './types';

export function createHttpStore(
  _base: string,
  _options: {
    fetch: typeof fetch;
    token: string;
    reloadToken: () => Promise<string | null>;
  },
): ChartStore & { kind: 'http'; folderProblems(): string[] } {
  throw new Error('createHttpStore lands in phase 2 lane b');
}
