/** Covers how the write tools meet a person's edits, over a real folder: refusals, consent and logs. */
import { expect, onTestFinished, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import type { ChartRecord, PutOptions } from '@openstudio/library/types';
import { createFileStore } from '../../src/file-store/file-store';
import type { RouteStore } from '../../src/routes/charts';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { tempFolder } from '../helpers/temp-folder';

const id = 'budget';
const csv = 'year,value\n2022,10\n2023,20\n2024,30';
const DRAFTED = Date.UTC(2026, 11, 26, 14, 0);
const EDITED = Date.UTC(2026, 11, 26, 14, 5);

const retitle = (title: string): OperationCall => ({ name: 'document.rename', input: { title } });
const describe = (text: string): OperationCall => ({
  name: 'text.set',
  input: { key: 'subtitle', text },
});
const hideLegend: OperationCall = { name: 'legend.setShown', input: { choice: 'off' } };

/** A folder's server with one agent, and a person who saves as the editor does, naming no agent. */
async function desk({ wrap = (store: RouteStore) => store } = {}) {
  const folder = tempFolder('studio-mcp-person-');
  const clock = { time: DRAFTED };
  const files = await createFileStore(folder, { now: () => clock.time });
  onTestFinished(() => files.close());
  const { client, records } = await mcpClient({
    era: 'modern',
    store: wrap(files),
    now: () => clock.time,
  });
  onTestFinished(() => client.close());
  const saved = async (key = id) => {
    const record = await files.get(key);
    if (!record) throw new Error(`Missing ${key}`);
    return { project: parseProject(record.body), revision: record.meta.revision };
  };
  return {
    folder,
    clock,
    files,
    saved,
    records,
    async personEdits(edits: OperationCall[], key = id) {
      let { project } = await saved(key);
      for (const edit of edits) {
        const applied = applyOperation(project, edit, { now: () => 0, newId: () => 'note-1' });
        if (!applied.ok) throw new Error(applied.message);
        project = applied.project;
      }
      await files.put({ meta: { id: key }, body: serializeProject(project) });
    },
    async call(name: string, args: Record<string, unknown>) {
      const reply = await client.callTool({ name, arguments: args });
      return { isError: reply.isError, text: textOf(reply), structured: reply.structuredContent };
    },
    /** The part names on each call's log record, for one tool. */
    logged: (tool: string) =>
      records
        .filter((record) => record.tool === tool)
        .map(({ outcome, refusedParts, acceptedParts }) => ({
          outcome,
          refusedParts,
          acceptedParts,
        })),
  };
}

/** The ids of a chart's notes, in order. */
const notesOf = ({ spec }: StudioProject) =>
  'annotations' in spec ? (spec.annotations ?? []).map(({ id }) => id) : [];

type Desk = Awaited<ReturnType<typeof desk>>;

/** The agent's draft: a line chart titled by the agent, in a session that writes no pictures. */
async function drafted(options?: Parameters<typeof desk>[0]) {
  const space = await desk(options);
  const reply = await space.call('create_chart', {
    id,
    csv,
    type: 'line',
    title: 'Draft',
    image: false,
  });
  expect(reply.isError).toBeUndefined();
  return space;
}

const change = (space: Desk, operations: OperationCall[], accept?: string[]) =>
  space.call('change_chart', { id, operations, image: false, ...(accept ? { accept } : {}) });

const personLine = async (space: Desk, key = id) =>
  (await space.call('read_chart', { id: key })).text
    .split('\n\n')
    .filter((line) => line.startsWith('A person set') || line.startsWith("OpenStudio can't"));

test('a person’s title survives the agent’s next one until the agent accepts it by name', async () => {
  const space = await drafted();
  expect(await personLine(space)).toEqual([]);
  space.clock.time = EDITED;
  await space.personEdits([retitle('Mine'), describe('Also mine')]);
  expect(await personLine(space)).toEqual([
    'A person set: title (26 Dec, 14:05 UTC), subtitle. Ask before changing these.',
  ]);
  const before = await space.saved();
  expect(await change(space, [retitle('Agent’s')])).toEqual({
    isError: true,
    text: 'A person set the title. Nothing was saved. If they asked for this, send the same call with accept: ["title"].',
    structured: undefined,
  });
  expect(await space.saved()).toEqual(before);

  expect((await change(space, [retitle('Agent’s')], ['title'])).isError).toBeUndefined();
  const after = await space.saved();
  expect([after.revision, after.project.spec.chrome?.title]).toEqual([3, 'Agent’s']);
  expect(await personLine(space)).toEqual([
    'A person set: subtitle (26 Dec, 14:05 UTC). Ask before changing these.',
  ]);
  expect((await change(space, [retitle('Agent’s own again')])).isError).toBeUndefined();
  expect(space.logged('change_chart')).toEqual([
    { outcome: 'error', refusedParts: ['title'], acceptedParts: undefined },
    { outcome: 'ok', refusedParts: undefined, acceptedParts: ['title'] },
    { outcome: 'ok', refusedParts: undefined, acceptedParts: undefined },
  ]);
});

test('parts set at different times each carry their own', async () => {
  const space = await drafted();
  await space.personEdits([retitle('Mine')]);
  space.clock.time = EDITED;
  await space.personEdits([describe('Later')]);
  expect(await personLine(space)).toEqual([
    'A person set: title (26 Dec, 14:00 UTC), subtitle (26 Dec, 14:05 UTC). Ask before changing these.',
  ]);
});

test('accepting one part leaves the others protected, and the refusal holds the whole list', async () => {
  const space = await drafted();
  await space.personEdits([retitle('Mine'), describe('Also mine')]);
  const before = await space.saved();
  const operations = [retitle('Agent’s'), describe('Agent’s too')];
  const refused = await change(space, operations, ['title']);
  expect(refused.text).toBe(
    'A person set the description. Nothing was saved. If they asked for this, send the same call with accept: ["title","subtitle"].',
  );
  expect(await space.saved()).toEqual(before);
  expect((await change(space, operations)).text).toBe(
    'A person set the title and the description. Nothing was saved. If they asked for this, send the same call with accept: ["title","subtitle"].',
  );
  expect((await change(space, operations, ['title', 'subtitle'])).isError).toBeUndefined();
  expect((await space.saved()).project.spec.chrome).toMatchObject({
    title: 'Agent’s',
    subtitle: 'Agent’s too',
  });
});

test('a title saved between the agent’s read and its write stops the retry', async () => {
  let landing: (() => Promise<void>) | undefined;
  const space = await drafted({
    // The person's save lands after the tool has read and checked the chart, just before its put.
    wrap: (store) =>
      new Proxy(store, {
        get(target, key) {
          if (key !== 'put') {
            const value = Reflect.get(target, key, target);
            return typeof value === 'function' ? value.bind(target) : value;
          }
          return async (record: ChartRecord, options?: PutOptions) => {
            const edit = landing;
            landing = undefined;
            await edit?.();
            return target.put(record, options);
          };
        },
      }),
  });
  landing = () => space.personEdits([retitle('Just now')]);
  expect(await change(space, [retitle('Agent’s')])).toMatchObject({
    isError: true,
    text: 'A person set the title. Nothing was saved. If they asked for this, send the same call with accept: ["title"].',
  });
  const { project, revision } = await space.saved();
  expect([revision, project.spec.chrome?.title]).toEqual([2, 'Just now']);
  expect(space.logged('change_chart')).toEqual([
    { outcome: 'error', refusedParts: ['title'], acceptedParts: undefined },
  ]);
});

test('a type change that would drop a person’s legend is refused, and accepting the type accepts it', async () => {
  const space = await desk();
  await space.call('create_chart', {
    id,
    csv: 'year,region,value\n2023,North,10\n2023,South,12\n2024,North,20\n2024,South,14',
    type: 'line',
    image: false,
  });
  await space.personEdits([hideLegend]);
  expect(await personLine(space)).toEqual([
    'A person set: legend (26 Dec, 14:00 UTC). Ask before changing these.',
  ]);
  const before = await space.saved();
  const toTable: OperationCall[] = [{ name: 'chartType.choose', input: { type: 'table' } }];
  expect((await change(space, toTable)).text).toBe(
    'A person set the legend. Nothing was saved. If they asked for this, send the same call with accept: ["legend"].',
  );
  expect(await space.saved()).toEqual(before);
  expect((await change(space, toTable, ['type'])).isError).toBeUndefined();
  expect((await space.saved()).project.chartType).toBe('table');
  expect(space.logged('change_chart').at(-1)?.acceptedParts).toEqual(['legend']);
});

test('a note a type change would drop is refused by its id, and its text stays out of the log', async () => {
  const space = await drafted();
  const note = { kind: 'text', x: '2023', y: '20', text: 'Private remark' };
  await space.personEdits([{ name: 'annotation.add', input: { draft: note } }]);
  const part = `note:${notesOf((await space.saved()).project)[0]}`;
  const toTable: OperationCall[] = [{ name: 'chartType.choose', input: { type: 'table' } }];
  const refused = await change(space, toTable);
  expect(refused.text).toBe(
    `A person set the note “${part.slice('note:'.length)}”. Nothing was saved. If they asked for this, send the same call with accept: ["${part}"].`,
  );
  expect(JSON.stringify(space.records)).not.toContain('Private remark');
  expect((await change(space, toTable, ['type'])).isError).toBeUndefined();
  expect(space.logged('change_chart').at(-1)?.acceptedParts).toEqual([part]);
});

test('a chart whose recipe can’t run still says what a person set', async () => {
  const space = await desk();
  const broken = serializeProject(brokenFilterChart());
  await space.call('create_chart', { id, csv: broken, image: false });
  await space.personEdits([retitle('Mine')]);
  expect(await personLine(space)).toEqual([
    'A person set: title (26 Dec, 14:00 UTC). Ask before changing these.',
  ]);
});

test('an exact copy starts its own record, so a person’s edit to it is protected', async () => {
  const space = await drafted();
  await space.call('duplicate_chart', { id, revision: 1, newId: 'copy', image: false });
  await space.personEdits([retitle('Mine')], 'copy');
  expect(await personLine(space, 'copy')).toEqual([
    'A person set: title (26 Dec, 14:00 UTC). Ask before changing these.',
  ]);
  expect(await personLine(space)).toEqual([]);
});

test('a chart only a person has saved protects nothing', async () => {
  const space = await drafted();
  const { project } = await space.saved();
  await space.files.put({ meta: { id: 'own' }, body: serializeProject(project) });
  await space.personEdits([retitle('Mine')], 'own');
  expect(await personLine(space, 'own')).toEqual([]);
  const polished = await space.call('change_chart', {
    id: 'own',
    operations: [retitle('Polished')],
    image: false,
  });
  expect(polished.isError).toBeUndefined();
});

test('a damaged record is said on read and allows the change', async () => {
  const space = await drafted();
  await space.personEdits([retitle('Mine')]);
  await writeFile(join(space.folder, '.openstudio/person-parts', `${id}.json`), 'not json');
  expect(await personLine(space)).toEqual([
    "OpenStudio can't tell what a person changed on this chart.",
  ]);
  expect((await change(space, [retitle('Agent’s')])).isError).toBeUndefined();
});

test.each([
  [['labels'], "accept lists labels, which this change doesn't touch."],
  [['note:gone'], "accept lists note:gone, which this change doesn't touch."],
  [['title', 'title'], 'accept lists title twice. List each part once.'],
  [
    ['period:2024<-2025'],
    '“period:2024<-2025” is not a part of a chart. Use title, subtitle, source, byline, notes, alt, type, columns, data, recipe, colors, highlight, axis:x, axis:y, legend, labels, size, motion, theme, map, table, sequence, publish, social, other or note:<id> in accept.',
  ],
  [['note:'], '“note:” is not a part of a chart.'],
])('accept %j is refused without a save', async (accept, message) => {
  const space = await drafted();
  const before = await space.saved();
  const refused = await change(space, [retitle('Agent’s')], accept);
  expect(refused.isError).toBe(true);
  expect(refused.text).toStartWith(message);
  expect(await space.saved()).toEqual(before);
});

test('an accepted name the change leaves alone is dropped from the list to send next', async () => {
  const space = await drafted();
  await space.personEdits([retitle('Mine')]);
  expect((await change(space, [retitle('Agent’s')], ['labels', 'title'])).text).toBe(
    'accept lists labels, which this change doesn\'t touch. Nothing was saved. To make the change, send the same call with accept: ["title"].',
  );
  expect((await change(space, [retitle('Agent’s')], ['labels'])).text).toBe(
    'accept lists labels, which this change doesn\'t touch. A person set the title. Nothing was saved. If they asked for this, send the same call with accept: ["title"].',
  );
});

test('an empty accept list accepts nothing', async () => {
  const space = await drafted();
  expect((await change(space, [retitle('Second draft')], [])).isError).toBeUndefined();
  await space.personEdits([retitle('Mine')]);
  expect((await change(space, [retitle('Agent’s')], [])).isError).toBe(true);
});

test('accepting a part nobody set saves without counting as an accepted refusal', async () => {
  const space = await drafted();
  expect((await change(space, [retitle('Agent’s')], ['title'])).isError).toBeUndefined();
  expect(space.logged('change_chart')).toEqual([
    { outcome: 'ok', refusedParts: undefined, acceptedParts: undefined },
  ]);
});

test('a preview says which parts a save would refuse and still previews', async () => {
  const space = await drafted();
  await space.personEdits([retitle('Mine')]);
  const checked = await space.call('check_chart', {
    id,
    revision: 2,
    operations: [retitle('Agent’s')],
  });
  expect(checked.isError).toBeUndefined();
  expect(checked.text.split('\n\n').slice(0, 4)).toEqual([
    'Preview only. No changes saved.',
    'Chart: budget',
    'Base revision: 2',
    'A person set the title. Saving this is refused unless they asked for it and the call has accept: ["title"].',
  ]);
  expect(space.logged('check_chart')).toEqual([
    { outcome: 'ok', refusedParts: undefined, acceptedParts: undefined },
  ]);
});

const correctValue: OperationCall = {
  name: 'data.setCells',
  input: { start: { row: 0, column: 'value' }, cells: [['11']] },
};
const replace = (space: Desk, args: Record<string, unknown>) =>
  space.call('replace_data', { id, image: false, ...args });

test('new rows over a value a person corrected are refused until the data is accepted', async () => {
  const space = await drafted();
  await space.personEdits([correctValue]);
  const before = await space.saved();
  const rows = { csv: 'year,value\n2023,20\n2024,30\n2025,40' };
  const refused = await replace(space, rows);
  expect(refused.isError).toBe(true);
  expect(refused.structured).toEqual({
    id,
    revision: 2,
    codes: [],
    parts: ['data'],
    lines: expect.any(Array),
  });
  expect(refused.text.split('\n\n')[0]).toBe('No changes saved.');
  expect(refused.text.split('\n\n').slice(-2)).toEqual([
    'A person set the data. If they asked for this, resend the same data and choices without preview. Include these fields.',
    '{"id":"budget","revision":2,"accept":["data"]}',
  ]);
  expect(await space.saved()).toEqual(before);
  expect((await replace(space, { ...rows, accept: ['data'] })).text).toBe(
    'Supply the chart id and revision from read_chart.',
  );
  expect(
    (await replace(space, { ...rows, revision: 2, accept: ['data'] })).isError,
  ).toBeUndefined();
  expect((await space.saved()).project.source.map(({ value }) => value)).toEqual([20, 30, 40]);
  expect(space.logged('replace_data')).toEqual([
    { outcome: 'error', refusedParts: ['data'], acceptedParts: undefined },
    { outcome: 'error', refusedParts: undefined, acceptedParts: undefined },
    { outcome: 'ok', refusedParts: undefined, acceptedParts: ['data'] },
  ]);
});

test('one review lists the codes and the parts, and only both together save', async () => {
  const space = await desk();
  await space.call('create_chart', { id, csv: 'State,2024\nUtah,9\nOhio,8', image: false });
  await space.personEdits([
    { name: 'data.setCells', input: { start: { row: 0, column: '2024' }, cells: [['10']] } },
  ]);
  const before = await space.saved();
  const rows = { revision: 2, csv: 'State,2025\nUtah,11\nOhio,12', mapping: { '2024': '2025' } };
  const code = 'period:2024<-2025';
  const preview = await replace(space, { ...rows, preview: true });
  expect(preview.isError).toBeUndefined();
  expect(preview.text.split('\n\n').slice(-2)).toEqual([
    'A person set the data. If they asked for this, resend the same data and choices without preview. Include these fields. They also confirm the consequences above.',
    `{"id":"budget","revision":2,"accept":["${code}","data"]}`,
  ]);
  for (const accept of [undefined, [code], ['data'], [code, 'data', 'legend']]) {
    const refused = await replace(space, { ...rows, ...(accept ? { accept } : {}) });
    expect([accept, refused.isError]).toEqual([accept, true]);
    expect(JSON.parse(refused.text.split('\n\n').at(-1) ?? '')).toEqual({
      id,
      revision: 2,
      accept: expect.arrayContaining([code, 'data']),
    });
    expect(await space.saved()).toEqual(before);
  }
  const twice = await replace(space, { ...rows, accept: [code, 'data', 'data'] });
  expect(twice.text).toBe('accept lists data twice. List each part once.');
  expect((await replace(space, { ...rows, accept: ['data', code] })).isError).toBeUndefined();
  expect((await space.saved()).revision).toBe(3);
  expect(space.logged('replace_data')[0]).toEqual({
    outcome: 'ok',
    refusedParts: undefined,
    acceptedParts: undefined,
  });
});
