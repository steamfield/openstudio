import { useState } from 'react';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import { Dropzone } from './Dropzone';

function Files() {
  const [file, setFile] = useState('');
  return (
    <>
      <Dropzone
        onFile={(file) => setFile(`${file.name}: ${file.type}`)}
        onChoose={() => setFile('Sample workbook')}
      />
      <output aria-label="Chosen file">{file}</output>
    </>
  );
}

it('offers the editor’s file formats, limits and fixture chooser, keeping unused text controls inert', async () => {
  const view = await render(
    <div className="prose">
      <div className="not-prose">
        <Files />
      </div>
    </div>,
  );
  const group = view.getByRole('group', { name: 'Paste a table or drop a file', exact: true });
  expect(group.getByRole('heading').element().textContent).toBe('Paste a table or drop a file');
  const headingStyle = getComputedStyle(group.getByRole('heading').element());
  expect({
    margin: headingStyle.marginTop,
    font: headingStyle.fontSize,
    leading: headingStyle.lineHeight,
  }).toEqual({ margin: '0px', font: '20px', leading: '26px' });
  const chooseStyle = getComputedStyle(
    group.getByRole('button', { name: 'Choose a file', exact: true }).element(),
  );
  expect({ height: chooseStyle.height, font: chooseStyle.fontSize }).toEqual({
    height: '28px',
    font: '12px',
  });

  await expect
    .element(group.getByRole('textbox', { name: 'Your data' }))
    .toHaveAttribute('readonly');
  await expect
    .element(group.getByRole('button', { name: 'Create chart' }))
    .toHaveAttribute('aria-disabled', 'true');
  expect(group.element().textContent).toBe(
    'Paste a table or drop a fileCopy cells from a spreadsheet and paste them here, or anywhere on this page.Choose a fileCSVTSVXLSXJSONUp to 5 MB and 20,000 rowsCreate chartTry this in the editor.',
  );
  await group.getByRole('button', { name: 'Choose a file', exact: true }).click();
  await expect
    .element(view.getByRole('status', { name: 'Chosen file' }))
    .toHaveTextContent('Sample workbook');
});

it('hands only the first native dropped file to its owner and clears the drag heading', async () => {
  const view = await render(<Files />);
  const heading = view
    .getByRole('heading', { name: 'Paste a table or drop a file', exact: true })
    .element();
  const transfer = new DataTransfer();
  transfer.items.add(new File(['Month,Trips\n2024-01,160'], 'trips.csv', { type: 'text/csv' }));
  transfer.items.add(new File(['ignored'], 'second.csv', { type: 'text/csv' }));
  heading.dispatchEvent(
    new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer }),
  );
  await expect
    .element(view.getByRole('heading', { name: 'Drop to import', exact: true }))
    .toBeVisible();
  heading.dispatchEvent(
    new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
  );
  await expect
    .element(view.getByRole('status', { name: 'Chosen file' }))
    .toHaveTextContent('trips.csv: text/csv');
  await expect
    .element(view.getByRole('heading', { name: 'Paste a table or drop a file', exact: true }))
    .toBeVisible();
});
