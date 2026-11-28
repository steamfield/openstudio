import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { downloadProject } from './support/documentMenu';
import { throttle } from './support/fixtures';
import { openEditor } from './support/shell';

const ROOT = path.join(import.meta.dirname, '..');
const APP_VERSION = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
  await openEditor(page);
});

test('project format: a download is version 2 with a chart type and a recipe', async ({ page }) => {
  const project = await downloadProject(page);
  expect(project).toMatchObject({
    format: 'openchart-studio',
    version: 2,
    writtenBy: APP_VERSION,
    chartType: 'line',
    recipe: [],
  });
  expect(project).not.toHaveProperty('preparation');
});
