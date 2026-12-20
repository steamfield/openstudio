/** Reader images are built from the saved specification, independently of a browser viewport. */
import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { FONT_FACES } from '../../src/fonts';
import { createServerGeography } from '../../src/geography';
import { renderPublish } from '../../src/publish/render';

test('uses the saved chart width and bundles the reader faces alongside a PNG', async () => {
  const project = newProject({ ...structuredClone(revenueSpec), width: 600, height: 400 });
  const original = structuredClone(project);
  const built = await renderPublish(project, {
    themes: createMemoryThemeStore(),
    geography: createServerGeography(),
    runtime: 'b'.repeat(64),
    bundled: await Promise.all(
      FONT_FACES.map(async (face) => ({
        ...face,
        data: await readFile(resolve(import.meta.dirname, '../../src', face.path)),
      })),
    ),
  });
  expect(project).toEqual(original);
  expect(built.fallback.width).toBe(600);
  expect(Array.from(built.fallback.bytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(built.fonts.find((font) => font.family === 'Inter')?.bundledHash).toMatch(
    /^[a-f0-9]{64}$/,
  );
});
