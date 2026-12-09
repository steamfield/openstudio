/**
 * A map on a large uploaded boundary file saves in local mode and reads back. The upload limit is
 * 10 MB, and indenting coordinates makes them about four times larger, so the chart file keeps the
 * boundaries on one line and the 20 MB limit is measured on the compact text.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { wardGridOfSize } from '@openstudio/geography/test/generated-uploads';
import { uploadedChoropleth } from '@openstudio/geography/test/uploaded-project';
import { createFileStore, type FileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { testApp } from '../helpers/app';
import { mcpTestApp } from '../helpers/mcp-client';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function fileStore(): Promise<{ store: FileStore; folder: string }> {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-large-upload-'));
  const store = (await createFileStore(folder, { now: () => 100 })) as FileStore;
  cleanups.push(async () => {
    await store.close();
    await rm(folder, { recursive: true, force: true });
  });
  return { store, folder };
}

/** A 300-row ward choropleth on an uploaded file of `bytes` bytes. */
function wardMap(bytes: number): StudioProject {
  const features: unknown = JSON.parse(wardGridOfSize(bytes));
  const rows = Array.from({ length: 300 }, (_, index) => ({
    Ward: `Ward ${index + 1}`,
    Rate: index % 10,
  }));
  return uploadedChoropleth('wards', { features, idField: 'name' }, rows);
}

/** What a reopened chart must equal: the project as the editor saves and reopens it. */
const reopened = (project: StudioProject) => parseProject(serializeProject(project));

describe.each([
  ['8 MB', 8_000_000],
  ['9.9 MB', 9_900_000],
])('an uploaded map on a %s file', (_size, bytes) => {
  const project = wardMap(bytes);
  const expected = reopened(project);

  test('saves through the file store and reads back', async () => {
    const { store, folder } = await fileStore();
    const meta = await store.put({ meta: { id: 'wards' }, body: serializeProject(project) });
    const file = await readFile(join(folder, 'charts', 'wards.studio.json'), 'utf8');
    expect(meta.bytes).toBe(new TextEncoder().encode(file).length);
    expect(meta.bytes).toBeLessThanOrEqual(20_000_000);
    expect(parseProject(file)).toEqual(expected);
  });

  test('saves through the HTTP PUT route and reads back', async () => {
    const { store } = await fileStore();
    const { app } = testApp({ store });
    const put = await app.request('/_studio/v1/charts/wards', {
      method: 'PUT',
      headers: { 'If-None-Match': '*' },
      body: serializeProject(project),
    });
    expect(put.status).toBe(200);
    const read = await app.request('/_studio/v1/charts/wards');
    const { body } = (await read.json()) as { body: string };
    expect(parseProject(body)).toEqual(expected);
  });

  test('saves through MCP saveChart and reads back', async () => {
    const { store } = await fileStore();
    const { context } = mcpTestApp({ store });
    const meta = await saveChart(context, 'wards', project, { expectedRevision: null });
    const record = await store.get('wards');
    expect(record?.meta).toEqual(meta);
    expect(parseProject(record?.body ?? '')).toEqual(expected);
  });
});
