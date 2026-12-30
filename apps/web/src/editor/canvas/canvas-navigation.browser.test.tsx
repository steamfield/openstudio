/** Keyboard navigation between the controls on either side of an editable chart. */
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { expect, test } from 'vitest';
import { renderStudio } from '../../test/studio';
import { preview, type Studio } from '../../test/visualize-step';

const controls = ['Chart width', 'Chart height', 'Zoom out'];
const parts = ['Title', 'Subtitle', 'Source', 'Byline', 'Footer', 'X axis', 'Y axis'];
const columns = [
  'Country',
  'Region',
  'GDP per person ($ thousands)',
  'Life expectancy (years)',
  'Population (millions)',
];
const orders = {
  line: ['Line chart', 'Chart', ...parts, 'OpenChart', ...controls],
  bar: ['Bar chart', 'Chart', ...parts, 'OpenChart', ...controls],
  choropleth: ['Alabama: 7.8%', 'OpenChart', ...controls],
  table: [
    ...columns.flatMap((name) => [name, name, `Sort by ${name}`]),
    'Rows',
    'Next page',
    'OpenChart',
    'Chart width',
    'Zoom out',
  ],
};

function focused(studio: Studio) {
  const element = document.activeElement;
  if (element instanceof SVGSVGElement)
    return (
      preview(studio)
        .getByText(/^Selected /)
        .query()
        ?.textContent?.replace(/^Selected /, '') ?? 'Chart'
    );
  if (element?.getAttribute('role') === 'rowgroup') return 'Rows';
  const name = element?.getAttribute('aria-label') ?? element?.textContent;
  return name?.split(' showing ')[0];
}
test.each(['line', 'bar', 'table', 'choropleth'] as const)(
  'Tab passes through the %s without switching inspector tabs',
  async (kind) => {
    const studio = await renderStudio({
      hash: '#/visualize/chart-type',
      project: chartProject(kind, { refine: 0, title: 'Finance' }),
    });
    const replay = studio.getByRole('button', { name: 'Replay', exact: true });
    (await replay.findElement()).focus();
    const selected = studio.getByRole('tab', { selected: true });
    const order = orders[kind];
    const forward = [];
    for (const _ of order) {
      await studio.userEvent.keyboard('{Tab}');
      forward.push([focused(studio), selected.element().textContent]);
    }
    expect(forward).toEqual(order.map((name) => [name, 'Chart type']));
    const reverse = [
      'Replay',
      ...order.slice(0, -1).filter((name) => !parts.includes(name)),
    ].reverse();
    const back = [];
    for (const _ of reverse) {
      await studio.userEvent.keyboard('{Shift>}{Tab}{/Shift}');
      back.push([focused(studio), selected.element().textContent]);
    }
    expect(back).toEqual(reverse.map((name) => [name, 'Chart type']));
  },
);

test.each(['{Enter}', '[Space]'])(
  '%s confirms the focused title and opens Annotate',
  async (key) => {
    const studio = await renderStudio({
      hash: '#/visualize/chart-type',
      project: chartProject('bar', { refine: 0, title: 'Finance' }),
    });
    const replay = studio.getByRole('button', { name: 'Replay', exact: true });
    (await replay.findElement()).focus();
    await studio.userEvent.keyboard('{Tab}{Tab}{Tab}');
    await expect
      .element(studio.getByRole('tab', { selected: true }))
      .toHaveTextContent('Chart type');
    await expect
      .element(preview(studio).getByText('Selected Title', { exact: true }))
      .toBeInTheDocument();
    await studio.userEvent.keyboard(key);
    await expect.element(studio.getByRole('tab', { selected: true })).toHaveTextContent('Annotate');
  },
);

test.each(['Refine', 'Annotate'])(
  'Tab leaves the legend and source link both ways on %s',
  async (tab) => {
    const project = authored('line', (chart) => {
      chart.chrome = { title: 'Sales', source: { text: 'Survey', href: 'https://example.org' } };
      chart.legend = { show: true };
      chart.endpointLabels = false;
    });
    const studio = await renderStudio({ project, hash: `#/visualize/${tab.toLowerCase()}` });
    const replay = studio.getByRole('button', { name: 'Replay', exact: true });
    (await replay.findElement()).focus();
    const reader = tab === 'Refine' ? ['Line chart'] : [];
    const native = ['Acme: visible', 'Beta: visible', 'Survey', 'OpenChart'];
    const stops = [
      ...reader,
      'Chart',
      'Title',
      'Source',
      'Legend',
      'X axis',
      'Y axis',
      ...native,
      'Chart width',
    ];
    const back = [...native.toReversed(), 'Chart', ...reader, 'Replay'];
    for (const [key, order] of [
      ['{Tab}', stops],
      ['{Shift>}{Tab}{/Shift}', back],
    ] as const) {
      const visited = [];
      for (const _ of order) {
        await studio.userEvent.keyboard(key);
        visited.push(focused(studio));
      }
      expect(visited).toEqual(order);
    }
    await expect.element(studio.getByRole('tab', { selected: true })).toHaveTextContent(tab);
  },
);
