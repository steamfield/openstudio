/** Fonts and PNG peers must survive both standalone distribution paths. */
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { chmod, copyFile, cp, mkdir, readdir, readFile, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { createFontMeasure, renderStaticPNG } from '@opendata-ai/openchart-vanilla/static-png';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import { newProject, serializeProject } from '@openstudio/core/project';
import { formatReport } from '@openstudio/core/render-report/format';
import { renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { FONT_FILES } from '@openstudio/fonts';
import { processHarness } from '../helpers/process';

const root = resolve(import.meta.dirname, '../../../..');
const api = join(root, 'apps/api');
const harness = processHarness();
afterEach(harness.cleanup);
afterAll(harness.cleanup);
beforeAll(async () => {
  if (process.env.OPENSTUDIO_BINARY) return;
  const built = await harness.command(
    [process.execPath, 'run', '--cwd', api, 'build', '--', '--compile'],
    root,
  );
  expect(built).toEqual({ status: 0, stdout: expect.any(String), stderr: expect.any(String) });
}, 120_000);

const fonts = await Promise.all(
  FONT_FILES.map(async (face) => ({
    ...face,
    data: await readFile(new URL(import.meta.resolve(`@openstudio/fonts/files/${face.file}`))),
  })),
);
const fontMeasure = createFontMeasure(fonts);
const project = newProject({
  ...structuredClone(revenueSpec),
  width: 400,
  height: 280,
  theme: { ...revenueSpec.theme, fonts: { family: 'Roboto' } },
});

async function sourceEntry(folder: string): Promise<string> {
  const source = join(folder, 'source # %20');
  await cp(join(api, 'src'), join(source, 'src'), { recursive: true });
  const dependencies = join(source, 'node_modules');
  await mkdir(join(dependencies, '@openstudio'), { recursive: true });
  for (const name of await readdir(join(api, 'node_modules'))) {
    if (name !== '@openstudio')
      await symlink(join(api, 'node_modules', name), join(dependencies, name));
  }
  for (const name of await readdir(join(api, 'node_modules/@openstudio'))) {
    const target = join(dependencies, '@openstudio', name);
    if (name === 'fonts') await cp(join(root, 'packages/fonts'), target, { recursive: true });
    else await symlink(join(api, 'node_modules/@openstudio', name), target);
  }
  return join(source, 'src/bin.ts');
}

test.each(['source', 'binary', 'npm'] as const)(
  '%s renders with embedded fonts and PNG peers outside the checkout',
  async (kind) => {
    const folder = await harness.temp();
    const command: string[] = [];
    if (kind === 'source') {
      command.push(process.execPath, await sourceEntry(folder));
    } else if (kind === 'binary') {
      const binary = join(folder, 'openstudio');
      await copyFile(
        process.env.OPENSTUDIO_BINARY ??
          join(api, 'dist', `openstudio-${process.platform}-${process.arch}`),
        binary,
      );
      await chmod(binary, 0o755);
      command.push(binary);
    } else {
      await cp(join(api, 'dist/npm'), join(folder, 'package'), { recursive: true });
      command.push(process.execPath, join(folder, 'package/main.js'));
    }
    const env = { ...process.env };
    delete env.OPENSTUDIO_ASSETS;
    delete env.OPENSTUDIO_DOCKER;
    if (kind === 'source') env.OPENSTUDIO_ASSETS = join(api, 'dist/web');
    const server = await harness.startLocal(
      (port) => [...command, 'local', join(folder, 'charts'), '--port', String(port), '--no-open'],
      folder,
      env,
    );
    const origin = `http://127.0.0.1:${server.port}`;
    const client = new Client(
      { name: 'release-fonts', version: '1' },
      { versionNegotiation: { mode: { pin: '2026-07-28' } } },
    );
    await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/mcp`)));
    try {
      const created = await client.callTool({
        name: 'create_chart',
        arguments: { csv: serializeProject(project), image: false },
      });
      expect(created.isError).not.toBe(true);
      const text = created.content.find((block) => block.type === 'text');
      if (text?.type !== 'text') throw new Error('Missing create report');
      const id = /^Chart: (.+)$/m.exec(text.text)?.[1];
      if (!id) throw new Error('Missing created id');
      // Supply the omitted body family independently of the packaged renderer.
      const family = resolveTheme(project.spec.theme).fonts.family;
      const measure: typeof fontMeasure = (...args) => {
        args[3] ??= family;
        return fontMeasure(...args);
      };
      const measured = renderReport(project, reportSizes(project), measure);
      // Pin both file sizes independently of the packaged renderer, alongside the font metrics.
      const report = formatReport({
        ...measured,
        sizes: measured.sizes.map((size) => ({
          ...size,
          image:
            size.size.id === 'chart'
              ? 'chart · Layout input 400 x 280 px (fixed). SVG 400 x 308.45 px. Browser PNG at 1x 400 x 308 px. MCP PNG 800 x 617 px.'
              : 'phone · Layout input 320 x 280 px (fixed). SVG 320 x 330.3 px. Browser PNG at 1x 320 x 330 px. MCP PNG 640 x 661 px.',
        })),
      });
      expect(report).not.toMatch(/Drawn with|Text widths are estimated/);
      const checked = await client.callTool({ name: 'check_chart', arguments: { id } });
      expect({ content: checked.content, isError: checked.isError }).toEqual({
        content: [{ type: 'text', text: `Chart: ${id}\n\nRevision: 1\n\n${report}` }],
        isError: undefined,
      });
      const result = await client.callTool({ name: 'render_chart', arguments: { id } });
      const svg = renderStaticSVG(project.spec, {
        width: 400,
        height: 280,
        measureText: measure,
      });
      const height = Number(/viewBox="0 0 [^ ]+ ([^"]+)"/.exec(svg)?.[1]);
      const bytes = await renderStaticPNG(imageSpec(project.spec, DEFAULT_IMAGE_OPTIONS), {
        width: 400,
        height,
        scale: Math.min(2, 1568 / Math.max(400, height)),
        darkMode: 'off',
        fonts,
      });
      expect({ content: result.content, isError: result.isError }).toEqual({
        content: [
          { type: 'image', mimeType: 'image/png', data: Buffer.from(bytes).toString('base64') },
        ],
        isError: undefined,
      });
      expect(server.output().stderr).toBe('');
    } finally {
      await client.close();
    }
  },
  30_000,
);
