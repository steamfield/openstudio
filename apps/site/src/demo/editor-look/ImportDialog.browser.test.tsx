import { useState } from 'react';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { ImportDialog } from './ImportDialog';

function Dialog() {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'new' | 'replace'>('new');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [result, setResult] = useState('Nothing submitted');
  const [open, setOpen] = useState(true);
  return (
    <>
      {open ? (
        <ImportDialog
          text={text}
          mode={mode}
          fields={['Month', 'Trips']}
          columns={text ? ['Month', 'Rides'] : []}
          mapping={mapping}
          onText={setText}
          onMode={setMode}
          onMapping={(field, column) => setMapping({ ...mapping, [field]: column })}
          onSubmit={() => setResult(JSON.stringify({ text, mode, mapping }))}
          onClose={() => setOpen(false)}
        />
      ) : null}
      <output aria-label="Import result">{result}</output>
    </>
  );
}
it('matches replacement columns with the editor’s trigger names and submits all choices', async () => {
  const view = await render(
    <div className="prose docs-prose">
      <div className="not-prose">
        <Dialog />
      </div>
    </div>,
  );
  await expect
    .element(view.getByRole('heading', { name: 'Start with your data', exact: true }))
    .toHaveStyle('font-size: 20px; line-height: 26px');
  const submit = view.getByRole('button', { name: 'Preview your data' });
  await expect.element(submit).toBeDisabled();
  const text = 'Month,Rides\n2024-01,50';
  await view.getByRole('textbox', { name: 'Or paste data' }).fill(text);
  await view.getByRole('button', { name: 'Start a new chart Import action', exact: true }).click();
  expect(
    view
      .getByRole('option')
      .elements()
      .map((element) => element.textContent),
  ).toEqual(['Start a new chart', 'Replace data · keep this design']);
  await view.getByRole('option', { name: 'Replace data · keep this design' }).click();
  await expect
    .element(view.getByRole('group', { name: 'Match replacement columns' }))
    .toBeVisible();
  await expect
    .element(view.getByRole('button', { name: 'Month Month', exact: true }))
    .toBeVisible();
  await view.getByRole('button', { name: 'Choose replacement column Trips', exact: true }).click();
  expect(
    view
      .getByRole('option')
      .elements()
      .map((element) => element.textContent),
  ).toEqual(['Month', 'Rides']);
  await view.getByRole('option', { name: 'Rides', exact: true }).click();
  await expect
    .element(view.getByRole('button', { name: 'Rides Trips', exact: true }))
    .toBeVisible();
  await view.getByRole('button', { name: 'Replace data', exact: true }).click();
  await expect
    .element(view.getByRole('status', { name: 'Import result' }))
    .toHaveTextContent(JSON.stringify({ text, mode: 'replace', mapping: { Trips: 'Rides' } }));
});
it('keeps file selection inert and closes with the editor’s close name', async () => {
  const view = await render(<Dialog />);
  const file = view.getByRole('button', { name: 'Choose a local file', exact: true });
  await expect.element(file).toHaveAttribute('aria-disabled', 'true');
  await file.click({ force: true });
  await expect
    .element(view.getByRole('status', { name: 'Import result' }))
    .toHaveTextContent('Nothing submitted');
  await view.getByRole('button', { name: 'Close Start with your data', exact: true }).click();
  await expect
    .element(view.getByRole('dialog', { name: 'Start with your data', exact: true }))
    .not.toBeInTheDocument();
});
