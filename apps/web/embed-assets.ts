import { mkdir, mkdtemp, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { buildEmbed } from '@openstudio/embed/build';
import type { Plugin } from 'vite';

const WATCHED_ROOTS = ['embed', 'mount', 'core'].map((name) =>
  path.resolve(import.meta.dirname, `../../packages/${name}/src`),
);
const OUTPUT_ROOT = path.join(import.meta.dirname, '.vite/embed');
const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};
interface Artifact {
  directory: string;
  readers: number;
}
/**
 * Serves existing files for any URL ending in /embed/<file>, excluding Vite's /@ and
 * /node_modules/ URLs. Each server publishes under .vite/embed/ in a directory prefixed
 * by its process ID. Temporary siblings keep builds isolated and reads consistent.
 */
export function embedAssets(): Plugin {
  let shutdown: (() => Promise<void>) | undefined;
  return {
    name: 'openstudio-embed',
    apply: 'serve',
    async configureServer(server) {
      await mkdir(OUTPUT_ROOT, { recursive: true });
      const output = await mkdtemp(path.join(OUTPUT_ROOT, `${process.pid}-`));
      let inputs = new Set<string>();
      let current: Artifact | undefined;
      const retired = new Set<Artifact>();
      let generation = 0;
      let pending: Promise<void> | undefined;
      let dirty = false;
      let closed = false;
      let failure: unknown;
      const publish = async () => {
        const temporary = await mkdtemp(path.join(output, '.build-'));
        try {
          const dependencies = await buildEmbed(temporary);
          const directory = path.join(output, String(++generation));
          await rename(temporary, directory);
          if (current) retired.add(current);
          current = { directory, readers: 0 };
          inputs = new Set(dependencies);
          server.watcher.add(dependencies);
          // Readers retain their immutable directory until their read completes.
          for (const artifact of retired) {
            if (artifact.readers) continue;
            await rm(artifact.directory, { recursive: true, force: true });
            retired.delete(artifact);
          }
        } finally {
          await rm(temporary, { recursive: true, force: true });
        }
      };
      const rebuild = () => {
        dirty = true;
        pending ??= (async () => {
          do {
            dirty = false;
            try {
              await publish();
              failure = undefined;
            } catch (cause) {
              failure = cause;
              server.config.logger.error(`Embed build failed: ${cause}`);
            }
          } while (dirty && !closed);
        })().finally(() => {
          pending = undefined;
        });
      };
      const changed = (file: string) => {
        if (inputs.has(file) || WATCHED_ROOTS.some((root) => file.startsWith(root + path.sep)))
          rebuild();
      };
      server.watcher.add(WATCHED_ROOTS);
      server.watcher.on('change', changed);
      rebuild();
      shutdown = async () => {
        closed = true;
        server.watcher.off('change', changed);
        await pending;
        await rm(output, { recursive: true, force: true });
      };
      server.middlewares.use(async (request, response, next) => {
        const url = request.url?.split('?')[0];
        if (!url || url.startsWith('/@') || url.startsWith('/node_modules/')) return next();
        const match = url.match(/\/embed\/(.+)$/);
        if (!match) return next();
        let relative: string;
        try {
          relative = decodeURIComponent(match[1]);
        } catch {
          return next();
        }
        if (path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) return next();
        await pending;
        if (failure) {
          response.statusCode = 500;
          response.end('The embed runtime could not be built.');
          return;
        }
        const artifact = current;
        if (!artifact) return next();
        const file = path.resolve(artifact.directory, relative);
        if (!file.startsWith(artifact.directory + path.sep)) return next();
        artifact.readers++;
        try {
          const handle = await open(file);
          try {
            if (!(await handle.stat()).isFile()) return next();
            const bytes = await handle.readFile();
            response.setHeader(
              'Content-Type',
              CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
            );
            response.setHeader('Cache-Control', 'no-cache');
            response.end(bytes);
          } finally {
            await handle.close();
          }
        } catch (cause) {
          if (
            cause instanceof Error &&
            'code' in cause &&
            ['ENOENT', 'ENOTDIR', 'EISDIR'].includes(String(cause.code))
          )
            next();
          else next(cause);
        } finally {
          artifact.readers--;
        }
      });
    },
    async closeBundle() {
      await shutdown?.();
    },
  };
}
