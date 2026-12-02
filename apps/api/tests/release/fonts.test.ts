/** Fonts and PNG peers must survive both standalone distribution paths. */
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { chmod, copyFile, cp, readFile } from 'node:fs/promises';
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

test.each([
  'binary',
  'npm',
] as const)('%s renders with embedded fonts and PNG peers outside the checkout', async (kind) => {
  const folder = await harness.temp();
  const command: string[] = [];
  if (kind === 'binary') {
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
    if (!text || text.type !== 'text') throw new Error('Missing create report');
    const id = /^Chart: (.+)$/m.exec(text.text)?.[1];
    if (!id) throw new Error('Missing created id');
    const report = formatReport(
      renderReport(project, reportSizes(project), (text, size, weight, family) =>
        fontMeasure(text, size, weight, family ?? resolveTheme(project.spec.theme).fonts.family),
      ),
    );
    expect(report).not.toMatch(/Drawn with|Text widths are estimated/);
    const checked = await client.callTool({ name: 'check_chart', arguments: { id } });
    expect({ content: checked.content, isError: checked.isError }).toEqual({
      content: [{ type: 'text', text: report }],
      isError: undefined,
    });
    const result = await client.callTool({ name: 'render_chart', arguments: { id } });
    const svg = renderStaticSVG(project.spec, {
      width: 400,
      height: 280,
      measureText: (text, size, weight, family) =>
        fontMeasure(text, size, weight, family ?? 'Roboto'),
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
}, 30_000);
