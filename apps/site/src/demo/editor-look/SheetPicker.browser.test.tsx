import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import { SheetPicker } from './SheetPicker';

function Sheets({ initial = '2023', empty = false }: { initial?: string; empty?: boolean }) {
  const [chosen, setChosen] = useState(initial);
  const [result, setResult] = useState('');
  return (
    <>
      <SheetPicker
        sheets={empty ? [] : [{ name: '2023' }, { name: '2024' }]}
        chosen={chosen}
        onChange={setChosen}
        onChoose={setResult}
        onCancel={() => setResult('Cancelled')}
      />
      <output aria-label="Sheet result">{result}</output>
    </>
  );
}

it('names the sheet dialog, chooses the second sheet and imports that choice', async () => {
  const view = await render(
    <div className="prose">
      <div className="not-prose">
        <Sheets />
      </div>
    </div>,
  );
  const dialog = view.getByRole('dialog', { name: 'Which sheet?', exact: true });
  const titleStyle = getComputedStyle(
    dialog.getByRole('heading', { name: 'Which sheet?', exact: true }).element(),
  );
  expect({
    margin: titleStyle.marginTop,
    font: titleStyle.fontSize,
    leading: titleStyle.lineHeight,
  }).toEqual({ margin: '0px', font: '20px', leading: '26px' });

  await expect
    .element(
      dialog.getByText('This workbook has 2 sheets. Choose the one to import.', { exact: true }),
    )
    .toBeVisible();
  const group = dialog.getByRole('radiogroup', { name: 'Sheet', exact: true });
  await expect.element(group.getByRole('radio', { name: '2023', exact: true })).toBeChecked();
  await group.getByText('2024', { exact: true }).click();
  expect(
    group
      .getByRole('radio', { checked: true })
      .elements()
      .map((radio) => (radio as HTMLInputElement).value),
  ).toEqual(['2024']);
  await dialog.getByRole('button', { name: 'Import sheet', exact: true }).click();
  await expect
    .element(view.getByRole('status', { name: 'Sheet result' }))
    .toHaveTextContent('2024');
});

for (const action of ['Cancel', 'Close Which sheet?', 'Escape']) {
  it(`cancels the sheet choice with ${action}`, async () => {
    const view = await render(<Sheets />);
    if (action === 'Escape') {
      await view
        .getByRole('radiogroup', { name: 'Sheet' })
        .getByText('2024', { exact: true })
        .click();
      await userEvent.keyboard('{Escape}');
    } else await view.getByRole('button', { name: action, exact: true }).click();
    await expect
      .element(view.getByRole('status', { name: 'Sheet result' }))
      .toHaveTextContent('Cancelled');
  });
}

for (const props of [{ initial: 'missing' }, { empty: true }]) {
  it(`refuses to import ${props.empty ? 'an empty sheet list' : 'an unknown sheet'}`, async () => {
    const view = await render(<Sheets {...props} />);
    await expect
      .element(view.getByRole('button', { name: 'Import sheet', exact: true }))
      .toBeDisabled();
    expect(view.getByRole('radio', { checked: true }).elements()).toEqual([]);
    expect(view.getByRole('status', { name: 'Sheet result' }).element().textContent).toBe('');
  });
}
