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
it('shows the editor’s named controls, address, code choices and downloadable columns', async () => {
  await render(<Example />);
  await userEvent.fill(
    page.getByRole('textbox', { name: 'Site address', exact: true }),
    'https://example.com/charts',
  );
  await expect
    .element(page.getByRole('button', { name: 'Download embed', exact: true }))
    .toBeEnabled();
  await expect
    .element(page.getByRole('button', { name: 'Test locally', exact: true }))
    .toHaveAttribute('aria-disabled', 'true');
  await expect.element(page.getByRole('button', { name: 'Copy', exact: true })).toBeEnabled();
  await page.getByRole('radiogroup', { name: 'Code' }).getByText('Iframe', { exact: true }).click();
  await expect.element(page.getByRole('radio', { name: 'Iframe', exact: true })).toBeChecked();
  await expect
    .element(page.getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(
      'Embed codeCopy<iframe src="https://example.com/charts/more-trips-each-year/index.html" title="More &quot;trips&quot; &amp; journeys" width="100%" height="322" style="border:0"></iframe>',
    );
  await page.getByText('Get the data', { exact: true }).click();
  await expect
    .element(page.getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(
      'Embed codeCopy<iframe src="https://example.com/charts/more-trips-each-year/index.html" title="More &quot;trips&quot; &amp; journeys" width="100%" height="348" style="border:0"></iframe>',
    );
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
