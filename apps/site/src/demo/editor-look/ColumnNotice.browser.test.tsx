import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import './editor-look.css';
import { ColumnNotice } from './ColumnNotice';

it('names the odd row and keeps the editor’s reading action live and row navigation inert', async () => {
  let message = 'Not read';
  const view = await render(
    <ColumnNotice
      column="Visitors"
      matched={2}
      total={3}
      row={3}
      value="unknown"
      onRead={() => {
        message = 'Read';
      }}
    />,
  );
  const region = view.getByRole('region', { name: 'Column notices' });
  await expect
    .element(region.getByRole('status'))
    .toHaveTextContent(
      'Visitors has mixed valuesVisitors is read as text. 2 of 3 values look like numbers. Row 3 holds “unknown”. A chart cannot use this column for values until it is a number.Go to row 3Read as number, leave row 3 empty',
    );
  const go = region.getByRole('button', { name: 'Go to row 3', exact: true });
  await expect.element(go).toHaveAttribute('aria-disabled', 'true');
  await go.click({ force: true });
  expect(message).toBe('Not read');
  await region
    .getByRole('button', { name: 'Read as number, leave row 3 empty', exact: true })
    .click();
  expect(message).toBe('Read');
});
