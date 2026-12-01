/** Builds each official browser SDK independently and reports gzipped emitted chunks. */
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const sdks = ['openai', '@anthropic-ai/sdk', '@google/genai'];
for (const sdk of sdks) {
  const entry = 'virtual:spike-sdk';
  const built = await build({
    configFile: false,
    envDir: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'spike-sdk-entry',
        resolveId: (id) => (id === entry ? `\0${entry}` : undefined),
        load: (id) =>
          id === `\0${entry}`
            ? sdk === '@google/genai'
              ? `export { GoogleGenAI } from '${sdk}';`
              : `export { default } from '${sdk}';`
            : undefined,
      },
    ],
    build: {
      write: false,
      minify: true,
      target: 'es2022',
      rollupOptions: {
        input: entry,
        preserveEntrySignatures: 'strict',
        output: { format: 'es', entryFileNames: 'sdk.js', codeSplitting: false },
      },
    },
  });
  const outputs = Array.isArray(built) ? built : [built];
  for (const output of outputs) {
    if (!('output' in output)) throw new Error(`Vite unexpectedly started a watcher for ${sdk}.`);
    for (const chunk of output.output) {
      if (chunk.type !== 'chunk') continue;
      const bytes = gzipSync(chunk.code).byteLength;
      console.log(
        `${sdk}\t${chunk.fileName}\t${bytes} bytes gzip (${(bytes / 1024).toFixed(2)} KiB)`,
      );
    }
  }
}
