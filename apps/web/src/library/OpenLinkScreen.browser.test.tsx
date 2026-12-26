/** Exercises the `#/open` screen, from arriving at a link to editing the chart it holds. */

import { newProject } from '@openstudio/core/project';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import chartLinks from '@openstudio/core/test/fixtures/chart-links.json';
import { pointMap } from '@openstudio/core/test/fixtures/publication-map';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { themeFixture } from '@openstudio/core/test/generate/themes';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { ChartThumbnail } from '../shared/ChartThumbnail';
import { openStore } from '../store/open-store';
import { savedProject } from '../test/opened-chart-id';
import { failChartWrites, restoreChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import type { Studio } from '../test/visualize-step';
import { OpenLinkScreen } from './OpenLinkScreen';

const SAVED_WHERE =
  'Charts are saved in this browser as you work. Back up your library before clearing browser data.';
const NARROW = { width: 900, height: 900 };
const WIDTH_NOTE =
  'The editor scrolls sideways in windows narrower than 1024 pixels. Copy this link to open it on a computer.';
const FEWER_SETTINGS =
  'Studio can add notes and change the size of this kind of chart, but has no settings for its marks.';

const CHART = chartProject('line', {
  title: 'Rents climb in every metro',
  source: 'Zillow Research',
  rows: 24,
}).spec;

const BAR = {
  mark: 'bar',
  data: [
    { country: 'Japan', years: 84.7 },
    { country: 'Brazil', years: 75.8 },
  ],
  encoding: {
    x: { field: 'years', type: 'quantitative' },
    y: { field: 'country', type: 'nominal' },
  },
  chrome: { title: 'Life expectancy' },
};

const WAFFLE = {
  mark: 'waffle',
  data: [
    { answer: 'Yes', share: 62 },
    { answer: 'No', share: 38 },
  ],
  encoding: {
    y: { field: 'share', type: 'quantitative' },
    color: { field: 'answer', type: 'nominal' },
  },
  chrome: { title: 'Most said yes' },
};

/** Everything after `#/open?` in a link that holds `text`. */
function parametersFor(text: string): string {
  return `openchart=10&json=${encodeURIComponent(text)}`;
}

function linkTo(spec: object): string {
  return `#/open?${parametersFor(JSON.stringify(spec))}`;
}

/** The compressed form of the shared fixture's bar chart, "Life expectancy". */
const COMPRESSED = chartLinks[0].payloads.playground;

/** Every chart in the library, deleted ones included, by id and revision. */
async function libraryCharts() {
  const { store } = await openStore();
  return (await store.list({ includeDeleted: true })).map(({ id, revision }) => ({ id, revision }));
}

/** Opens `hash` and returns the library as it was before the screen could touch it. */
async function arriveAt(hash: string) {
  let before: Awaited<ReturnType<typeof libraryCharts>> = [];
  const studio = await renderStudio({
    hash,
    beforeMount: async () => {
      before = await libraryCharts();
    },
  });
  expect(before).toHaveLength(1);
  return { studio, before };
}

/** Every address the page requests from here on, until the test ends. */
function requestedAddresses(): string[] {
  const addresses: string[] = [];
  const observer = new PerformanceObserver((list) => {
    addresses.push(...list.getEntries().map((entry) => entry.name));
  });
  observer.observe({ type: 'resource' });
  onTestFinished(() => observer.disconnect());
  return addresses;
}

function heading(studio: Studio, title: string) {
  return studio.getByRole('heading', { name: title, level: 1, exact: true });
}

function editButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Edit chart', exact: true });
}

/** Waits until the editor shows the chart titled `title` on a Visualize tab. */
async function expectOpenedOn(studio: Studio, title: string, tab: string) {
  await expect
    .element(studio.getByRole('button', { name: `${title}, document menu`, exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('tab', { name: tab, exact: true }))
    .toHaveAttribute('aria-selected', 'true');
}

function spyOnErrors() {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  return log;
}

test('a link shows its chart and where a copy will be kept, and saves nothing', async () => {
  const { studio, before } = await arriveAt(linkTo(CHART));
  await expect.element(heading(studio, 'Rents climb in every metro')).toBeVisible();
  const main = studio.getByRole('main');
  const picture = main.getByRole('img', { name: 'Preview: Line chart', exact: true });
  await expect.element(picture).toBeVisible();
  await expect.poll(() => (picture.element() as HTMLImageElement).naturalWidth).toBeGreaterThan(0);
  await expect.element(main.getByText('24 rows', { exact: true })).toBeVisible();
  await expect.element(main.getByText('Source: Zillow Research', { exact: true })).toBeVisible();
  await expect.element(main.getByText(SAVED_WHERE, { exact: true })).toBeVisible();
  await expect.element(editButton(studio)).toBeEnabled();
  await expect
    .element(main.getByRole('link', { name: 'Go to library', exact: true }))
    .toHaveAttribute('href', '#/');
  await expect.element(main.getByText(FEWER_SETTINGS)).not.toBeInTheDocument();
  expect(await libraryCharts()).toEqual(before);
});

test('an untitled chart with authored alt text and a source that names itself reads once', async () => {
  const studio = await renderStudio({
    hash: linkTo({
      ...BAR,
      chrome: { source: { text: 'Source: World Bank', href: 'https://worldbank.org' } },
      a11y: { description: 'Japan lives longest.' },
    }),
  });
  await expect.element(heading(studio, 'Untitled chart')).toBeVisible();
  await expect
    .element(studio.getByRole('img', { name: 'Japan lives longest.', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText('Source: World Bank', { exact: true })).toBeVisible();
});

function copyButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Copy link', exact: true });
}

test('a narrow window offers the full chart address to open on a computer', async () => {
  const studio = await renderStudio({ hash: linkTo(CHART), viewport: NARROW });
  await expect.element(studio.getByText(WIDTH_NOTE, { exact: true })).toBeVisible();
  const address = location.href;
  await copyButton(studio).click();
  const confirmation = studio.getByRole('main').getByRole('status');
  await expect.element(confirmation).toBeVisible();
  expect(confirmation.element().textContent).toBe('Copied.');
  expect(await navigator.clipboard.readText()).toBe(address);
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
});

test('the width note and Copy link stay hidden at editor width', async () => {
  const studio = await renderStudio({
    hash: linkTo(CHART),
    viewport: { width: 1024, height: 900 },
  });
  await expect.element(editButton(studio)).toBeVisible();
  await expect.element(studio.getByText(WIDTH_NOTE, { exact: true })).not.toBeVisible();
  await expect.element(copyButton(studio)).not.toBeInTheDocument();
});

test.each(['missing', 'refused'])(
  'a %s clipboard offers a manual copy instead of success',
  async (reason) => {
    const studio = await renderStudio({ hash: linkTo(BAR), viewport: NARROW });
    const clipboard = navigator.clipboard;
    if (reason === 'missing') {
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
      onTestFinished(() => {
        Object.defineProperty(navigator, 'clipboard', { value: clipboard });
      });
    } else {
      const denied = vi
        .spyOn(clipboard, 'writeText')
        .mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
      onTestFinished(() => denied.mockRestore());
    }
    await copyButton(studio).click();
    const notice = studio.getByRole('alert');
    await expect.element(notice).toBeVisible();
    expect(notice.element().textContent).toBe(
      'Could not copy the linkCopy the link from the address bar instead.',
    );
    await expect.element(studio.getByText('Copied.', { exact: true })).not.toBeInTheDocument();
    await expect.element(copyButton(studio)).toBeEnabled();
    expect(await clipboard.readText()).toBe('');
  },
);

test('an empty #/open has no link to copy in a narrow window', async () => {
  const studio = await renderStudio({ hash: '#/open', viewport: NARROW });
  await expectFailure(
    studio,
    'This link has no chart in it. Go back to where you found it and open it again.',
  );
  await expect.element(copyButton(studio)).not.toBeInTheDocument();
});

test('Edit chart makes one copy in place of the link, which Back does not return to', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const before = await libraryCharts();
  await expect.element(heading(studio, 'All charts')).toBeVisible();
  location.hash = linkTo(CHART);
  await expect.element(editButton(studio)).toBeVisible();
  const entries = history.length;
  await editButton(studio).click();
  await expectOpenedOn(studio, 'Rents climb in every metro', 'Refine');
  expect(location.hash).toMatch(/^#\/chart\/[^/]+\/visualize\/refine$/);
  expect(history.length).toBe(entries);
  expect(await libraryCharts()).toHaveLength(before.length + 1);
  history.back();
  await expect.element(heading(studio, 'All charts')).toBeVisible();
  expect(location.hash).toBe('#/');
});

test("the copy keeps the look its spec carries, not the author's default theme", async () => {
  const theme = themeFixture();
  const studio = await renderStudio({
    hash: linkTo(BAR),
    themes: { stored: [theme], defaultId: theme.id },
  });
  await editButton(studio).click();
  await expectOpenedOn(studio, 'Life expectancy', 'Refine');
  expect((await savedProject()).spec).toEqual(
    newProject(structuredClone(BAR) as SupportedSpec).spec,
  );
});

test('a table shows its first rows and opens on Chart type', async () => {
  const cities = ['Austin', 'Boise', 'Chicago', 'Denver', 'El Paso', 'Fresno'];
  const studio = await renderStudio({
    hash: linkTo({
      type: 'table',
      data: cities.map((city) => ({ city })),
      columns: [{ key: 'city', label: 'City' }],
      chrome: { title: 'Six cities' },
    }),
  });
  const picture = studio.getByRole('img', { name: 'Preview: Table', exact: true });
  await expect.element(picture).toBeVisible();
  const drawing = decodeURIComponent((picture.element() as HTMLImageElement).src);
  expect(cities.filter((city) => drawing.includes(city))).toEqual(cities.slice(0, 5));
  await editButton(studio).click();
  await expectOpenedOn(studio, 'Six cities', 'Chart type');
});

test('a compressed link shows its chart', async () => {
  const studio = await renderStudio({ hash: `#/open?openchart=10&spec=${COMPRESSED}` });
  await expect.element(heading(studio, 'Life expectancy')).toBeVisible();
  await expect.element(studio.getByText('2 rows', { exact: true })).toBeVisible();
});

test('a picture the spec names is requested only once Edit chart is pressed', async () => {
  const logo = new URL('/linked-logo.png', location.href).href;
  let requested: string[] = [];
  const studio = await renderStudio({
    hash: linkTo({
      type: 'table',
      data: [{ city: 'Austin', logo }],
      columns: [
        { key: 'city', label: 'City' },
        { key: 'logo', label: 'Logo', image: {} },
      ],
      chrome: { title: 'City logos' },
    }),
    beforeMount: () => {
      requested = requestedAddresses();
    },
  });
  const picture = studio.getByRole('img', { name: 'Preview: Table', exact: true });
  await expect.element(picture).toBeVisible();
  await expect.poll(() => (picture.element() as HTMLImageElement).naturalWidth).toBeGreaterThan(0);
  // This request leaves after anything the screen asked for, so its entry arrives after theirs.
  const marker = new URL('/after-the-preview.png', location.href).href;
  await new Promise((settled) => {
    const image = new Image();
    image.onload = image.onerror = settled;
    image.src = marker;
  });
  await expect.poll(() => requested).toContain(marker);
  expect(requested).not.toContain(logo);
  await editButton(studio).click();
  await expect.poll(() => requested).toContain(logo);
});

test('a map shows its type drawing and opens on Refine', async () => {
  const studio = await renderStudio({ hash: linkTo(pointMap) });
  await expect.element(heading(studio, 'Places')).toBeVisible();
  await expect.element(studio.getByText('1 row', { exact: true })).toBeVisible();
  const main = studio.getByRole('main');
  await expect.element(main.getByRole('img')).not.toBeInTheDocument();
  const drawing = await render(<ChartThumbnail kind="map" colored />);
  await expect.poll(() => drawing.container.innerHTML).toContain('<svg');
  expect(main.element().innerHTML).toContain(drawing.container.innerHTML);
  await drawing.unmount();
  await editButton(studio).click();
  await expectOpenedOn(studio, 'Places', 'Refine');
});

test('a chart Studio has no settings for says so and opens on Annotate', async () => {
  const studio = await renderStudio({ hash: linkTo(WAFFLE) });
  await expect.element(studio.getByText(FEWER_SETTINGS, { exact: true })).toBeVisible();
  await editButton(studio).click();
  await expectOpenedOn(studio, 'Most said yes', 'Annotate');
});

test('pressing Edit chart twice makes one chart', async () => {
  const studio = await renderStudio({ hash: linkTo(BAR) });
  const before = await libraryCharts();
  const button = (await editButton(studio).findElement()) as HTMLButtonElement;
  button.click();
  button.click();
  await expectOpenedOn(studio, 'Life expectancy', 'Refine');
  expect(await libraryCharts()).toHaveLength(before.length + 1);
});

test('a second link in the same tab replaces the first chart', async () => {
  const readings = Array.from({ length: 1200 }, (_, index) => ({ hour: index, level: index % 7 }));
  const studio = await renderStudio({
    hash: linkTo({
      mark: 'line',
      data: readings,
      encoding: {
        x: { field: 'hour', type: 'quantitative' },
        y: { field: 'level', type: 'quantitative' },
      },
      chrome: { title: 'Tide by the hour' },
    }),
  });
  await expect.element(heading(studio, 'Tide by the hour')).toBeVisible();
  await expect.element(studio.getByText('1,200 rows', { exact: true })).toBeVisible();
  location.hash = linkTo(BAR);
  await expect.element(heading(studio, 'Life expectancy')).toBeVisible();
  await expect.element(studio.getByText('2 rows', { exact: true })).toBeVisible();
  await expect.element(heading(studio, 'Tide by the hour')).not.toBeInTheDocument();
});

test('leaving for the library saves nothing', async () => {
  const { studio, before } = await arriveAt(linkTo(BAR));
  await studio.getByRole('main').getByRole('link', { name: 'Go to library', exact: true }).click();
  await expect.element(heading(studio, 'All charts')).toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'Life expectancy', exact: true }))
    .not.toBeInTheDocument();
  expect(await libraryCharts()).toEqual(before);
});

/**
 * Nested past what the spec reader's recursion can follow, so reading it overflows the stack:
 * a failure no refusal covers. The marker stands for the link's private text.
 */
const TOO_DEEP = JSON.stringify({ ...BAR, private: 'PRIVATE-MARKER' }).replace(
  /}$/,
  `,"nested":${'['.repeat(100_000)}${']'.repeat(100_000)}}`,
);

test('a link that fails after its screen closed reports nothing', async () => {
  const log = spyOnErrors();
  const host = document.createElement('div');
  // Opening and closing in one task leaves the link's result to land after the screen is gone.
  // The app cannot do that on cue, because it renders each route change in a task of its own.
  const root = createRoot(host);
  flushSync(() => root.render(<OpenLinkScreen parameters={parametersFor(TOO_DEEP)} />));
  expect(host.textContent).toContain('Opening the chart');
  flushSync(() => root.unmount());
  // This link's failure comes later, so by the time it shows the closed one has settled.
  const studio = await renderStudio({ hash: `#/open?${parametersFor(TOO_DEEP)}` });
  await expect.element(studio.getByRole('alert')).toBeVisible();
  expect(log).toHaveBeenCalledTimes(1);
});

test('an unexpected failure shows a fixed sentence and is logged once, without the link', async () => {
  const log = spyOnErrors();
  const studio = await renderStudio({ hash: `#/open?${parametersFor(TOO_DEEP)}` });
  await expectFailure(studio, 'Something went wrong while opening this link.');
  expect(log.mock.calls.map(([message]) => message)).toEqual(['Could not open the chart link.']);
  const [, cause] = log.mock.calls[0];
  expect(cause).toBeInstanceOf(RangeError);
  const logged = `${cause.message}${cause.stack}${cause.cause}`;
  expect(logged).not.toContain('PRIVATE-MARKER');
  expect(logged).not.toContain('[[');
});

/** The whole failure notice, with the way back to the library. */
async function expectFailure(studio: Studio, message: string) {
  const notice = studio.getByRole('alert');
  await expect.element(notice).toBeVisible();
  expect(notice.element().textContent).toBe(`Could not open this link${message}Go to library`);
  await expect
    .element(notice.getByRole('link', { name: 'Go to library', exact: true }))
    .toHaveAttribute('href', '#/');
  await expect.element(editButton(studio)).not.toBeInTheDocument();
}

const REFUSALS = [
  {
    link: 'no chart',
    parameters: '',
    message: 'This link has no chart in it. Go back to where you found it and open it again.',
  },
  {
    link: 'a compressed chart cut short',
    parameters: `openchart=10&spec=${COMPRESSED.slice(0, 120)}`,
    message:
      'This link is damaged or incomplete, often because an app cut it short. Copy the whole link and open it again.',
  },
  {
    link: 'more than 5 MB of text',
    parameters: `json=${'x'.repeat(5_000_001)}`,
    message: "This link's chart is larger than 5 MB, the most Studio opens from a link.",
  },
  {
    link: 'text that is not JSON',
    parameters: parametersFor('{"mark": "bar",'),
    message: 'This link does not hold a chart in JSON.',
  },
  {
    link: 'a newer OpenChart',
    parameters: `openchart=11&json=${encodeURIComponent(JSON.stringify(BAR))}`,
    message:
      'This chart was made for a newer OpenChart than this Studio reads. Update Studio, or open the link in the hosted one.',
  },
  {
    link: 'a Studio project',
    parameters: parametersFor(JSON.stringify(newProject(BAR as SupportedSpec))),
    message: 'Links hold a single OpenChart spec. Import this file from New chart instead.',
  },
  {
    link: 'a sankey',
    parameters: parametersFor(
      JSON.stringify({
        type: 'sankey',
        data: [{ from: 'Coal', to: 'Power', amount: 3 }],
        encoding: {
          source: { field: 'from', type: 'nominal' },
          target: { field: 'to', type: 'nominal' },
          value: { field: 'amount', type: 'quantitative' },
        },
      }),
    ),
    message:
      'Studio edits single charts, tables and maps. This link holds a different kind of OpenChart graphic.',
  },
  {
    link: 'an invalid spec',
    parameters: parametersFor(
      JSON.stringify({
        ...BAR,
        encoding: { ...BAR.encoding, y: { field: 'nation', type: 'nominal' } },
      }),
    ),
    message:
      'Spec error: encoding.y.field "nation" does not exist in data. Available columns: country, years',
  },
  {
    link: 'too many rows',
    parameters: parametersFor(
      JSON.stringify({ ...BAR, data: Array.from({ length: 20_001 }, () => BAR.data[0]) }),
    ),
    message: 'Studio accepts up to 20,000 rows.',
  },
];

test.each(REFUSALS)('a link with $link says why and saves nothing', async (row) => {
  const log = spyOnErrors();
  const { studio, before } = await arriveAt(`#/open?${row.parameters}`);
  await expectFailure(studio, row.message);
  expect(await libraryCharts()).toEqual(before);
  expect(log).not.toHaveBeenCalled();
});

test('a full library keeps the chart on screen, and Edit chart works once there is room', async () => {
  const log = spyOnErrors();
  const studio = await renderStudio({ hash: linkTo(BAR) });
  const before = await libraryCharts();
  await expect.element(editButton(studio)).toBeVisible();
  failChartWrites();
  await editButton(studio).click();
  const notice = studio.getByRole('alert');
  await expect.element(notice).toBeVisible();
  expect(notice.element().textContent).toBe(
    'Could not create the chartThis browser is out of space; download a project or delete charts.',
  );
  await expect.element(heading(studio, 'Life expectancy')).toBeVisible();
  await expect.element(studio.getByRole('img', { name: /^Preview: / })).toBeVisible();
  expect(await libraryCharts()).toEqual(before);
  expect(log.mock.calls.map(([message]) => message)).toEqual(['Could not create the chart.']);

  restoreChartWrites();
  await editButton(studio).click();
  await expectOpenedOn(studio, 'Life expectancy', 'Refine');
  expect(await libraryCharts()).toHaveLength(before.length + 1);
});

test('a browser that keeps no charts says so in place of where charts are saved', async () => {
  const original = IDBFactory.prototype.open;
  const denied = vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(function (
    this: IDBFactory,
    name,
    version,
  ) {
    if (name === 'openstudio') throw new DOMException('Denied', 'SecurityError');
    return original.call(this, name, version);
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => {
    denied.mockRestore();
    warn.mockRestore();
  });
  const studio = await renderStudio({ hash: linkTo(BAR) });
  const main = studio.getByRole('main');
  await expect
    .element(main.getByText('This browser is not keeping charts', { exact: true }))
    .toBeVisible();
  await expect
    .element(main.getByText('Download projects to save your work.', { exact: true }))
    .toBeVisible();
  await expect.element(editButton(studio)).toBeEnabled();
  await expect.element(main.getByText(SAVED_WHERE, { exact: true })).not.toBeInTheDocument();
});
