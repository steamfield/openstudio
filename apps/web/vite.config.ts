import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildEmbed } from '@openstudio/embed/build';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

/** Serves the same standalone artifacts in the editor and its browser tests. */
function embedAssets(): Plugin {
  return {
    name: 'openstudio-embed',
    apply: 'serve',
    async configureServer(server) {
      const output = path.join(import.meta.dirname, '.vite/embed');
      let inputs = new Set<string>();
      const rebuild = async () => {
        inputs = new Set(await buildEmbed(output));
        server.watcher.add([...inputs]);
      };
      let pending = rebuild();
      await pending;
      const changed = (file: string) => {
        if (
          !inputs.has(file) &&
          !file.startsWith(
            path.resolve(import.meta.dirname, '../../packages/embed/src') + path.sep,
          ) &&
          !file.startsWith(path.resolve(import.meta.dirname, '../../packages/mount/src') + path.sep)
        )
          return;
        pending = pending.then(rebuild, rebuild);
        void pending.catch((cause: unknown) =>
          server.config.logger.error(`Embed build failed: ${cause}`),
        );
      };
      server.watcher.on('change', changed);
      server.httpServer?.once('close', () => server.watcher.off('change', changed));
      server.middlewares.use(async (request, response, next) => {
        const match = request.url?.split('?')[0].match(/\/embed\/(.+)$/);
        if (!match) return next();
        try {
          const file = path.resolve(output, decodeURIComponent(match[1]));
          if (!file.startsWith(output + path.sep)) {
            response.statusCode = 404;
            response.end();
            return;
          }
          await pending;
          const bytes = await readFile(file);
          response.setHeader(
            'Content-Type',
            file.endsWith('.json')
              ? 'application/json'
              : file.endsWith('.css')
                ? 'text/css'
                : 'text/javascript',
          );
          response.setHeader('Cache-Control', 'no-cache');
          response.end(bytes);
        } catch (cause) {
          if (cause instanceof Error && 'code' in cause && cause.code === 'ENOENT') {
            response.statusCode = 404;
            response.end();
          } else next(cause);
        }
      });
    },
  };
}

// Resolve OpenChart through its published exports. No repository source aliases.
// A per-checkout cache: worktrees share node_modules through a symlink, and one shared
// node_modules/.vite let parallel browser test runs overwrite each other's optimized deps.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  cacheDir: '.vite',
  plugins: [tailwindcss(), embedAssets()],
});
