import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { mcpClient } from '../helpers/mcp-client';

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

test('render guidance describes the PNG cap for explicit dimensions too', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  try {
    const { tools } = await client.listTools();
    expect(tools.find(({ name }) => name === 'render_chart')?.description).toBe(
      'Render a chart, table or map as PNG (default) or SVG, at a size preset or explicit dimensions in light or dark mode. Use PNG to judge the picture and SVG for exact inspection; PNG output always has a long edge of at most 1,568 px, including at explicit dimensions. For a settled sequence SVG supply id, revision and stepId, optionally with proposed operations to preview without saving.',
    );
    const docs = await read('../../docs/mcp.md');
    expect(
      docs.split('\n\n').find((paragraph) => paragraph.startsWith('Keep formatted reports')),
    ).toBe(
      'Keep formatted reports under 6,000 characters, writes under 8,000 characters\n' +
        'plus at most one image, and errors under 2,000 characters on the fixture set.\n' +
        'PNG pictures always have a long edge of at most 1,568 px, including when\n' +
        "`render_chart` receives explicit dimensions. SVG is not downscaled; a table's\n" +
        'height follows its content. Report sizes are authored chart dimensions or\n' +
        '768 by 480, then Phone at 320 by 400. Fixes are advice with operation paths and values;\n' +
        '`publish.applyFix` remains unexposed.\n',
    );
  } finally {
    await client.close();
  }
});

test('bundled PNG peers and conformance use exact catalog versions as dev dependencies', async () => {
  const root = JSON.parse(await read('../../../../package.json'));
  const api = JSON.parse(await read('../../package.json'));
  const expected = {
    '@modelcontextprotocol/conformance': '0.2.0-alpha.12',
    '@cf-wasm/resvg': '0.4.0',
    fontkit: '3.0.0',
    'bidi-js': '1.1.0',
    'unicode-properties': '2.0.2',
    buffer: '6.0.3',
  };
  expect(
    Object.fromEntries(Object.keys(expected).map((name) => [name, root.catalog[name]])),
  ).toEqual(expected);
  expect(
    Object.fromEntries(Object.keys(expected).map((name) => [name, api.devDependencies[name]])),
  ).toEqual(Object.fromEntries(Object.keys(expected).map((name) => [name, 'catalog:'])));
  expect(api.dependencies ?? {}).toEqual({});
});

test('local-mode guidance includes logging flags, MCP bearer auth and the log directory', async () => {
  const docs = await read('../../../../docs/local-mode.md');
  const flags = docs.split('## Flags\n\n')[1]?.split('\n\n')[0];
  expect(flags).toBe(
    [
      '| Flag | Effect |',
      '| --- | --- |',
      "| `--ensure` | Join the folder's server or start one in the [background](#run-in-the-background), then exit. |",
      "| `--json` | With `--ensure`, print the server's details as JSON. |",
      "| `--port <number>` | Choose a port instead of `6170` outside Docker. `--port auto` tries the folder's last port, then `6170`, then any free port. |",
      '| `--no-open` | Print the editor URL without opening the browser. |',
      '| `--public-url <url>` | Set the public origin; enables token mode outside accounts mode, which requires it. |',
      '| `--trust-proxy` | Trust forwarded headers; requires a public URL. |',
      "| `--token` | Require the terminal's token link for the first editor visit and `Authorization: Bearer <token>` for `/mcp`. Accounts mode refuses this flag. |",
      '| `--host <address>` | Docker-only override: `0.0.0.0` is accepted only with `OPENSTUDIO_DOCKER=1`. Native local mode always uses `127.0.0.1`. |',
      '| `--log-level <level>` | Server file level: `trace`, `debug`, `info` (default), `warn`, `error`, `fatal` or `silent`. Stderr stays at `warn`; with `OPENSTUDIO_LOG_STDOUT=1` records go to stdout at this level instead. |',
      '| `--log-mcp-args` | Include up to 4 KB of arguments per tool call in the MCP log. |',
      '| `--version` or `-v` | Print the installed version; use without `local`. |',
    ].join('\n'),
  );
  expect(docs.split('\n\n').find((paragraph) => paragraph.startsWith('Logs live in'))).toBe(
    'Logs live in `.openstudio/logs/`, not a top-level `logs/` folder. Arguments are\n' +
      'omitted from tool logs unless `--log-mcp-args` is set. The generated\n' +
      '`.openstudio/.gitignore` excludes this working state from Git; a Git commit of\n' +
      '`charts/` alone is not a backup of the whole folder. Keep the token private.',
  );
});
