/** Checks that the guide's links and runnable recipes open the example chart in Studio. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { type ChartSpec, MARK_TYPES } from '@opendata-ai/openchart-core';
import { linkedChart } from '@openstudio/core/chart-link/linked-chart';
import { decodeJsonPayload, decodeSpecPayload } from '@openstudio/core/chart-link/payload';
import { readChartLink } from '@openstudio/core/chart-link/read-link';
import { deriveChartType } from '@openstudio/core/chart-type';
import { expect, it } from 'vitest';

const guide = readFileSync('src/content/docs/share/open-from-a-link.mdx', 'utf8');
const example: ChartSpec = {
  mark: 'bar',
  data: [
    { day: 'Mon', rides: 12 },
    { day: 'Tue', rides: 18 },
  ],
  encoding: {
    x: { field: 'day', type: 'nominal' },
    y: { field: 'rides', type: 'quantitative' },
  },
};

async function checkLink(url: string, form: 'spec' | 'json') {
  const prefix = 'https://studio.steamfield.io/app/#/open?';
  const link = readChartLink(url.slice(prefix.length));
  expect(url).toBe(`${prefix}openchart=10&${form}=${link.payload}`);
  if (form === 'spec') expect(link.payload).toMatch(/^[A-Za-z0-9_-]+$/);
  const text =
    link.form === 'spec' ? await decodeSpecPayload(link.payload) : decodeJsonPayload(link.payload);
  expect(linkedChart(text).spec).toEqual(example);
}

it('both example links open the two days of rides', async () => {
  const links = Array.from(guide.matchAll(/^```text\n(.+)\n```$/gm), (match) => match[1]);
  expect(links).toHaveLength(2);
  await checkLink(links[0], 'spec');
  await checkLink(links[1], 'json');
});

it.each(['Browser', 'Node', 'Python'])(
  'the %s recipe prints a compressed link to the example chart',
  async (language) => {
    const section = guide.split(`### ${language}\n`)[1]?.split('\n##')[0];
    const recipe = section?.match(/```(?:js|python)\n([\s\S]*?)\n```/)?.[1];
    if (!recipe) throw new Error(`Missing ${language} recipe`);
    expect(recipe.split('\n').length).toBeLessThan(10);
    // Node supplies the browser recipe's native Web Streams and CompressionStream APIs.
    const url =
      language === 'Python'
        ? execFileSync('python3', ['-c', recipe], { encoding: 'utf8' })
        : execFileSync(process.execPath, ['--input-type=module', '-e', recipe], {
            encoding: 'utf8',
          });
    await checkLink(url.trim(), 'spec');
  },
);

it('the editable marks list matches the marks Studio recognizes', () => {
  const list = guide.match(/^Studio has mark settings for (.+)\.$/m)?.[1] ?? '';
  const documented = Array.from(list.matchAll(/`([^`]+)`/g), (match) => match[1]);
  const editable = [...MARK_TYPES].filter(
    (mark) => deriveChartType({ ...example, mark } as ChartSpec) !== 'custom',
  );
  expect(documented.sort()).toEqual(editable.sort());
});
