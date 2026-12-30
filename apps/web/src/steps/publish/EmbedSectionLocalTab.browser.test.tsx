/** Test locally: the blocked tab, the local page's safety and its CSV link. */
import type { EmbedDocument } from '@openstudio/core/embed-document';
import { newProject } from '@openstudio/core/project';
import { expect, onTestFinished, test, vi } from 'vitest';
import { embedAssetURL } from '../../editor/commands/embed-download';
import { captureProjectDownloadBytes } from '../../test/document-menu';
import { symbolMarks } from '../../test/map-marks';
import { renderStudio } from '../../test/studio';
import { symbolMapFrom } from '../visualize/refine/map/fixtures/symbol-map-project';
import { chart, embed } from './EmbedSection.test-support';

test('Test locally reports a blocked tab inline without a download or failure notice', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const files = captureProjectDownloadBytes();
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    open.mockRestore();
    log.mockRestore();
  });
  const local = embed(studio).getByRole('button', { name: 'Test locally', exact: true });
  await local.click();
  await expect
    .element(local)
    .toHaveAccessibleDescription(
      'Your browser blocked the new tab. Allow pop-ups for this site, then try again.',
    );
  expect(files).toEqual([]);
  expect(log.mock.calls).toEqual([]);
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
});

test('Test locally draws a malicious cell as data with no injected code and revokes its blobs on leaving', async () => {
  const attack = "</script><img src=x onerror='document.documentElement.dataset.injected=1'>";
  const project = newProject({
    ...chart,
    chrome: { title: attack },
    data: [{ Year: attack, Rate: 2 }],
  });
  project.published = { columns: 'chart', getTheData: ['Year'] };
  const studio = await renderStudio({ hash: '#/publish', project });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const tabs: Window[] = [];
  const realOpen = window.open.bind(window);
  const open = vi.spyOn(window, 'open').mockImplementation((...args) => {
    const tab = realOpen(...args);
    if (tab) tabs.push(tab);
    return tab;
  });
  onTestFinished(() => {
    for (const tab of tabs) tab.close();
    open.mockRestore();
  });
  await embed(studio).getByRole('button', { name: 'Test locally', exact: true }).click();
  // The click opens about:blank before the editor builds the folder and navigates the tab.
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText('Your local embed is ready.', { exact: true }),
    )
    .toBeVisible();
  expect(tabs.length).toBe(1);
  const tab = tabs[0];
  await expect
    .poll(() => ({ protocol: tab.location.protocol, state: tab.document.readyState }))
    .toEqual({ protocol: 'blob:', state: 'complete' });
  expect(tab.opener).toBeNull();
  expect.soft(tab.document.documentElement.dataset.injected).toBeUndefined();
  expect.soft(tab.document.querySelector('img[src="x"]')).toBeNull();
  await expect.poll(() => tab.document.querySelector('#openstudio-embed svg') !== null).toBe(true);
  const inline: EmbedDocument = JSON.parse(
    tab.document.getElementById('openstudio-chart')?.textContent ?? 'null',
  );
  expect(inline.spec.data).toEqual([{ Year: attack, Rate: 2 }]);
  expect(tab.document.querySelector('#openstudio-embed > img')).toBeNull();
  const source = new DOMParser().parseFromString(
    await (await fetch(tab.location.href)).text(),
    'text/html',
  );
  const fallbackURL = source.querySelector('img')?.src;
  const fontSheet = source.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')[1];
  const css = await (await fetch(fontSheet?.href ?? '')).text();
  const fontURL = css.match(/url\("([^"]+)"\)/)?.[1];
  expect(fallbackURL?.startsWith('blob:')).toBe(true);
  expect(fontURL?.startsWith('blob:')).toBe(true);
  expect(
    source.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content'),
  ).toBe(
    `script-src ${embedAssetURL('runtime/')}; object-src 'none'; base-uri 'none'; style-src * blob: data: 'unsafe-inline'; font-src * blob: data:; img-src * blob: data:`,
  );
  const urls = [
    tab.location.href,
    ...Array.from(
      tab.document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
      (link) => link.href,
    ),
  ];
  expect(urls.every((url) => url.startsWith('blob:'))).toBe(true);
  if (!fallbackURL || !fontURL) throw new Error('Missing fallback or font URL.');
  const csvURL = tab.document.querySelector<HTMLAnchorElement>('a[download="data.csv"]')?.href;
  if (!csvURL) throw new Error('Missing first preview CSV.');
  const firstURLs = [...urls, fallbackURL, fontURL, csvURL];
  const firstStyles = await (await fetch(urls[1])).text();
  await embed(studio).getByRole('button', { name: 'Test locally', exact: true }).click();
  await expect.poll(() => tabs.length).toBe(2);
  await expect
    .poll(() => tabs[1].document.querySelector('#openstudio-embed svg') !== null)
    .toBe(true);
  for (const url of firstURLs) expect((await fetch(url)).ok).toBe(true);
  expect(await (await fetch(csvURL)).text()).toBe(`Year\n${attack}`);
  expect(await (await fetch(urls[1])).text()).toBe(firstStyles);
  const secondPage = new DOMParser().parseFromString(
    await (await fetch(tabs[1].location.href)).text(),
    'text/html',
  );
  const secondSheets = Array.from(
    secondPage.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
    (link) => link.href,
  );
  const secondCSS = await (await fetch(secondSheets[1])).text();
  const secondFont = secondCSS.match(/url\("([^"]+)"\)/)?.[1];
  const secondFallback = secondPage.querySelector('img')?.src;
  if (!secondFont || !secondFallback) throw new Error('Missing second preview assets.');
  const secondURLs = [tabs[1].location.href, ...secondSheets, secondFont, secondFallback];
  tabs[0].close();
  await expect
    .poll(async () => {
      try {
        await fetch(firstURLs[0]);
        return false;
      } catch {
        return true;
      }
    })
    .toBe(true);
  for (const url of firstURLs) await expect(fetch(url)).rejects.toThrow();
  for (const url of secondURLs) expect((await fetch(url)).ok).toBe(true);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  for (const url of [...firstURLs, ...secondURLs]) await expect(fetch(url)).rejects.toThrow();
});

test('The local CSP refuses inline scripts while the absolute runtime draws', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  let tab: Window | null = null;
  const realOpen = window.open.bind(window);
  const open = vi.spyOn(window, 'open').mockImplementation((...args) => {
    tab = realOpen(...args);
    return tab;
  });
  onTestFinished(() => {
    tab?.close();
    open.mockRestore();
  });
  await embed(studio).getByRole('button', { name: 'Test locally', exact: true }).click();
  await expect
    .poll(
      () =>
        tab?.document.querySelector('#openstudio-embed svg') !== null &&
        tab?.location.protocol === 'blob:',
    )
    .toBe(true);
  if (!tab) throw new Error('No local tab.');
  const local: Window = tab;
  const violations: string[] = [];
  local.addEventListener('securitypolicyviolation', (event) =>
    violations.push(`${event.effectiveDirective}:${event.blockedURI}`),
  );
  const script = local.document.createElement('script');
  script.textContent = "document.documentElement.dataset.cspProbe = 'ran'";
  local.document.body.append(script);
  expect(local.document.documentElement.dataset.cspProbe).toBeUndefined();
  await expect.poll(() => violations).toEqual(['script-src-elem:inline']);
});

test('Test locally offers the chosen CSV from a blob download link', async () => {
  const project = {
    ...newProject(chart),
    published: { columns: 'chart' as const, getTheData: ['Year'] },
  };
  const studio = await renderStudio({ hash: '#/publish', project });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  let tab: Window | null = null;
  const realOpen = window.open.bind(window);
  const open = vi.spyOn(window, 'open').mockImplementation((...args) => {
    tab = realOpen(...args);
    return tab;
  });
  onTestFinished(() => {
    tab?.close();
    open.mockRestore();
  });
  await embed(studio).getByRole('button', { name: 'Test locally', exact: true }).click();
  await expect
    .poll(() => tab?.document.querySelector('a[download="data.csv"]')?.getAttribute('href'))
    .toMatch(/^blob:/);
  if (!tab) throw new Error('No local tab.');
  const local: Window = tab;
  const link = local.document.querySelector<HTMLAnchorElement>('a[download="data.csv"]');
  if (!link) throw new Error('Missing data link.');
  expect(link.textContent).toBe('Get the data');
  const response = await fetch(link.href);
  expect(response.headers.get('content-type')).toBe('text/csv');
  expect(await response.text()).toBe('Year\n2023\n2025');
});

test('Test locally shows the city names the author chose to include', async () => {
  const project = await symbolMapFrom(
    'City,Lat,Lon,Visits\nAustin,30.27,-97.74,120\nColumbus,39.96,-83,80\nAtlanta,33.75,-84.39,95',
  );
  const studio = await renderStudio({ hash: '#/publish', project });
  await expect
    .element(
      studio.getByText('Readers won’t see the symbol names in the City column.', { exact: true }),
    )
    .toBeVisible();
  await studio.getByRole('button', { name: 'Include symbol names' }).click();
  await studio.getByRole('button', { name: 'Go to Embed' }).click();
  const open = vi.spyOn(window, 'open');
  onTestFinished(() => {
    for (const result of open.mock.results) if (result.type === 'return') result.value?.close();
    open.mockRestore();
  });
  await embed(studio).getByRole('button', { name: 'Test locally' }).click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText('Your local embed is ready.', { exact: true }),
    )
    .toBeVisible();
  const tab = open.mock.results[0]?.value as Window;
  await expect
    .poll(() => symbolMarks(tab.document).map((symbol) => symbol.getAttribute('aria-label')))
    .toEqual(['Austin', 'Atlanta', 'Columbus']);
});
