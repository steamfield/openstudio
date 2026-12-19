import { useState } from 'react';
import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { EmbedPanel } from './EmbedPanel';
import '../../styles/global.css';

function Example() {
  const [address, onAddress] = useState('');
  const [code, onCode] = useState<'responsive' | 'iframe'>('responsive');
  const [selected, onData] = useState<string[]>([]);
  return (
    <EmbedPanel
      slug="more-trips-each-year"
      title={'More "trips" & journeys'}
      height={321.2}
      address={address}
      onAddress={onAddress}
      code={code}
      onCode={onCode}
      selected={selected}
      onData={onData}
      columns={['Year', 'Trips']}
    />
  );
}
const IFRAME_SNIPPET = (height: number) =>
  `Embed codeCopy<iframe src="https://example.com/charts/more-trips-each-year/index.html" title="More &quot;trips&quot; &amp; journeys" width="100%" height="${height}" style="border:0"></iframe>`;

/** Fills the site address and picks Iframe code, as a reader of the demo would. */
async function iframeAtAddress() {
  await userEvent.fill(
    page.getByRole('textbox', { name: 'Site address', exact: true }),
    'https://example.com/charts',
  );
  await page.getByRole('radiogroup', { name: 'Code' }).getByText('Iframe', { exact: true }).click();
  await expect.element(page.getByRole('radio', { name: 'Iframe', exact: true })).toBeChecked();
}

it('offers Download embed and Copy, with Test locally disabled', async () => {
  await render(<Example />);
  await expect
    .element(page.getByRole('button', { name: 'Download embed', exact: true }))
    .toBeEnabled();
  await expect
    .element(page.getByRole('button', { name: 'Test locally', exact: true }))
    .toHaveAttribute('aria-disabled', 'true');
  await expect.element(page.getByRole('button', { name: 'Copy', exact: true })).toBeEnabled();
});

it('Iframe code uses the site address, the escaped title and the rounded-up height', async () => {
  await render(<Example />);
  await iframeAtAddress();
  await expect
    .element(page.getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(IFRAME_SNIPPET(322));
});

it('Get the data checks every column and adds the data link row to the iframe height', async () => {
  await render(<Example />);
  await iframeAtAddress();
  await expect
    .element(page.getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(IFRAME_SNIPPET(322));
  await page.getByText('Get the data', { exact: true }).click();
  await expect
    .element(page.getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(IFRAME_SNIPPET(348));
  const columns = page.getByRole('group', { name: 'Columns readers can download' });
  expect(
    columns
      .getByRole('checkbox')
      .elements()
      .map((element) => ({
        name: (element as HTMLInputElement).labels?.[0]?.textContent,
        checked: (element as HTMLInputElement).checked,
      })),
  ).toEqual([
    { name: 'Year', checked: true },
    { name: 'Trips', checked: true },
  ]);
});

it('the last downloadable column stays checked and explains why', async () => {
  await render(<Example />);
  await page.getByText('Get the data', { exact: true }).click();
  const columns = page.getByRole('group', { name: 'Columns readers can download' });
  await expect.element(columns.getByRole('checkbox', { name: 'Year', exact: true })).toBeEnabled();
  await columns.getByText('Trips', { exact: true }).click();
  await expect.element(columns.getByRole('checkbox', { name: 'Year', exact: true })).toBeDisabled();
  await expect
    .element(columns.getByRole('checkbox', { name: 'Trips', exact: true }))
    .not.toBeChecked();
  await expect
    .element(
      page.getByText('Choose at least one column, or turn off Get the data.', { exact: true }),
    )
    .toBeVisible();
});
