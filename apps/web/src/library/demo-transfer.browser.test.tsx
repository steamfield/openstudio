/** A transfer is explicit and always preserves the original browser project. */
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, test } from 'vitest';
import { openBrowserStore } from '../store/open-store';
import { demoMember } from '../test/demo';
import { renderStudio } from '../test/studio';

test('copying a browser chart gives the member a new id and leaves the original intact', async () => {
  let member!: Awaited<ReturnType<typeof demoMember>>;
  const studio = await renderStudio({
    hash: '#/',
    project: newProject({
      ...structuredClone(revenueSpec),
      chrome: { ...revenueSpec.chrome, title: 'Working copy in this browser' },
    }),
    beforeMount: async () => {
      member = await demoMember(true);
    },
  });
  const { store } = await openBrowserStore();
  const [source] = await store.list();
  const chart = await store.get(source.id);
  const move = studio.getByRole('button', { name: 'Move to my account', exact: true });
  await expect.element(move).toBeVisible();
  const titles = async () =>
    (await member.listCharts()).charts.filter((chart) => chart.title === source.title);
  expect(await titles()).toEqual([]);
  await move.click();
  await expect.element(studio.getByText('Moved', { exact: true })).toBeVisible();
  const copies = await titles();
  expect(copies.map((copy) => copy.id)).toEqual([expect.any(String)]);
  const [copy] = copies;
  expect(copy.id).not.toBe(source.id);
  const record = await (await member.request(`/charts/${copy.id}`)).json();
  expect(JSON.parse(record.body)).toEqual(JSON.parse(chart?.body ?? 'null'));
  expect(await store.get(source.id)).toEqual(chart);
});

test('the demo sign-in landing offers a browser chart without automatically copying it', async () => {
  let member!: Awaited<ReturnType<typeof demoMember>>;
  const studio = await renderStudio({
    hash: '#/',
    beforeMount: async () => {
      member = await demoMember();
    },
  });
  await expect
    .element(
      studio
        .getByRole('list', { name: 'Charts in this browser' })
        .getByRole('button', { name: 'Move to my account' }),
    )
    .toBeEnabled();
  expect((await member.listCharts()).charts).toEqual([]);
  await expect
    .element(studio.getByText('That chart is not on the server.'))
    .not.toBeInTheDocument();
});
