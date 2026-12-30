/** A rejected grid value stays at its cell, with a way to correct or keep it. */
import { expect, test } from 'vitest';
import { paste } from '../../test/clipboard';
import {
  downloadProject,
  importData,
  importTable,
  readAs,
  type Studio,
} from '../../test/data-step';
import { cell, editCell, expectCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';

const DATA = 'Place,Rate\nAlder,5.3\nBirch,4.9\nCedar,4.4\nDune,3.9\nElm,3.7\nFir,8.1';
const REASON = "“8.1*” isn't a number. Rate reads numbers like 1234.5.";

async function openData() {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, DATA);
  return studio;
}

test('the grid accepts a currency amount in a plain number column', async () => {
  const studio = await openData();
  await cell(studio, 'Rate', 1).dblClick();
  await studio.getByRole('textbox', { name: 'Rate, row 1', exact: true }).fill('$1,250.5');
  await studio.userEvent.keyboard('{Enter}');
  await expectCell(studio, 'Rate', 1, '1250.5');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Edit Rate, row 1');
});

async function rejectValue(studio: Studio, key = 'Enter') {
  await cell(studio, 'Rate', 6).dblClick();
  const input = studio.getByRole('textbox', { name: 'Rate, row 6', exact: true });
  await input.fill('8.1*');
  await studio.userEvent.keyboard(`{${key}}`);
  return input;
}

for (const key of ['Enter', 'Tab']) {
  test(`A value the column can't read keeps the editor open with the reason (${key})`, async () => {
    const studio = await openData();
    const input = await rejectValue(studio, key);
    await expect.element(input).toHaveValue('8.1*');
    await expect.element(input).toHaveFocus();
    await expect.element(input).toHaveAttribute('aria-invalid', 'true');
    await expect.element(input).toHaveAccessibleDescription(REASON);
    const edited = studio.getByRole('group', { name: 'Rate, row 6 error', exact: true });
    await expect.element(edited.getByRole('alert')).toHaveTextContent(REASON);
    await expect.element(edited.getByRole('button', { name: 'Read Rate as text' })).toBeVisible();
    await expect
      .element(studio.getByRole('region', { name: 'Notification', exact: true }))
      .not.toBeInTheDocument();
    await input.fill('8.1');
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(input).not.toBeInTheDocument();
    await expectCell(studio, 'Rate', 6, '8.1');
    await expect.element(edited.getByRole('alert')).not.toBeInTheDocument();
  });
}

test('A rejected blur keeps the draft and focus at the first cell', async () => {
  const studio = await openData();
  await cell(studio, 'Rate', 6).dblClick();
  const input = studio.getByRole('textbox', { name: 'Rate, row 6', exact: true });
  await input.fill('8.1*');
  await cell(studio, 'Rate', 1).click();
  await expect.element(input).toHaveValue('8.1*');
  await expect.element(input).toHaveFocus();
  await cell(studio, 'Rate', 1).dblClick();
  await expect.element(input).toHaveValue('8.1*');
  await input.fill('9.1');
  await cell(studio, 'Rate', 1).click();
  await expect.element(input).not.toBeInTheDocument();
  await expectCell(studio, 'Rate', 6, '9.1');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Edit Rate, row 6');
});

test('Leaving Data with a rejected draft warns that the value was not saved', async () => {
  const studio = await openData();
  const input = await rejectValue(studio);
  await expect.element(input).toHaveAccessibleDescription(REASON);
  await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
  await expect.element(studio.getByRole('grid', { name: 'Data editor' })).not.toBeInTheDocument();
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .poll(() => notice.getByRole('status').element().textContent)
    .toBe("“8.1*” in Rate wasn't saved.Go back to Data and edit row 6 again.");
  await expect.element(notice.getByRole('img', { name: 'Warning', exact: true })).toBeVisible();
  await expect
    .element(notice.getByRole('button', { name: 'Dismiss notification', exact: true }))
    .toBeVisible();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expectCell(studio, 'Rate', 6, '8.1');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('Read as text fixes a rejected value', async () => {
  const studio = await openData();
  const before = await downloadProject(studio);
  const input = await rejectValue(studio);
  await expect.element(input).toHaveAccessibleDescription(REASON);
  await studio
    .getByRole('group', { name: 'Rate, row 6 error' })
    .getByRole('button', { name: 'Read Rate as text' })
    .click();
  await expect.element(input).not.toBeInTheDocument();
  await expectCell(studio, 'Rate', 6, '8.1*');
  const after = await downloadProject(studio);
  expect(after.source.map((row: Record<string, unknown>) => [row.Place, row.Rate])).toEqual([
    ['Alder', '5.3'],
    ['Birch', '4.9'],
    ['Cedar', '4.4'],
    ['Dune', '3.9'],
    ['Elm', '3.7'],
    ['Fir', '8.1*'],
  ]);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Read Rate as text and edit row 6');
  await undo.click();
  expect((await downloadProject(studio)).source).toEqual(before.source);
  await expect.element(undo).toBeDisabled();
});

test('Escape after a rejected value restores the cell', async () => {
  const studio = await openData();
  const input = await rejectValue(studio);
  await expect.element(input).toHaveAccessibleDescription(REASON);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(input).not.toBeInTheDocument();
  await expectCell(studio, 'Rate', 6, '8.1');
  await expect.element(cell(studio, 'Rate', 6)).toHaveFocus();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('A refused paste names the row and shows the cell', async () => {
  const studio = await openData();
  await cell(studio, 'Rate', 5).click();
  await paste(await cell(studio, 'Rate', 5).findElement(), '6.1\n8.1*');
  const notice = studio.getByRole('region', { name: 'Data editor' }).getByRole('status');
  await expect.element(notice.getByText("Paste didn't fit Rate", { exact: true })).toBeVisible();
  await expect
    .element(notice.getByText("“8.1*” in row 6 isn't a number.", { exact: true }))
    .toBeVisible();
  await notice.getByRole('button', { name: 'Show the cell', exact: true }).click();
  await expect.element(cell(studio, 'Rate', 6)).toHaveFocus();
  await expectCell(studio, 'Rate', 5, '3.7');
  await expectCell(studio, 'Rate', 6, '8.1');
  await notice.getByRole('button', { name: 'Read Rate as text', exact: true }).click();
  await expect.element(notice).not.toBeInTheDocument();
  await expectCell(studio, 'Rate', 5, '6.1');
  await expectCell(studio, 'Rate', 6, '8.1*');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Read Rate as text and paste');
});

test('Read as number lists and empties the unreadable values', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Place,Rate\nAlder,5.3\nBirch,8.1*\nCedar,9.2*');
  await readAs(studio, 'Rate', 'Number');
  const header = studio.getByRole('region', { name: 'Rate column error', exact: true });
  const notice = header.getByRole('status');
  await expect
    .element(notice.getByText("Some Rate values aren't numbers", { exact: true }))
    .toBeVisible();
  await expect
    .element(notice.getByText('“8.1*” and others would become empty.', { exact: true }))
    .toBeVisible();
  await notice.getByRole('button', { name: 'Show the first one', exact: true }).click();
  await expect.element(cell(studio, 'Rate', 2)).toHaveFocus();
  await expect.element(header).not.toBeInTheDocument();
  await readAs(studio, 'Rate', 'Number');
  await notice
    .getByRole('button', { name: 'Read as number, leave rows 2 and 3 empty', exact: true })
    .click();
  await expect.element(notice).not.toBeInTheDocument();
  expect(
    (await downloadProject(studio)).source.map((row: Record<string, unknown>) => [
      row.Place,
      row.Rate,
    ]),
  ).toEqual([
    ['Alder', 5.3],
    ['Birch', null],
    ['Cedar', null],
  ]);
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Read Rate as number and leave 2 values empty');
});

test('A paste with two rejected columns offers each fix before writing the block', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, 'Place,Rate,Count\nAlder,5.3,10\nBirch,4.9,20');
  await cell(studio, 'Rate', 1).click();
  await paste(await cell(studio, 'Rate', 1).findElement(), '8.1*\t9.2*');
  const notice = studio.getByRole('region', { name: 'Data editor' }).getByRole('status');
  await notice.getByRole('button', { name: 'Read Rate as text', exact: true }).click();
  await expect.element(notice.getByText("Paste didn't fit Count", { exact: true })).toBeVisible();
  await expect
    .element(notice.getByText("“9.2*” in row 1 isn't a number.", { exact: true }))
    .toBeVisible();
  await expectCell(studio, 'Rate', 1, '5.3');
  await expectCell(studio, 'Count', 1, '10');
  await notice.getByRole('button', { name: 'Read Count as text', exact: true }).click();
  await expect.element(notice).not.toBeInTheDocument();
  expect(
    (await downloadProject(studio)).source.map((row: Record<string, unknown>) => [
      row.Place,
      row.Rate,
      row.Count,
    ]),
  ).toEqual([
    ['Alder', '8.1*', '9.2*'],
    ['Birch', '4.9', '20'],
  ]);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Read Rate and Count as text and paste');
  await undo.click();
  expect(
    (await downloadProject(studio)).source.map((row: Record<string, unknown>) => [
      row.Place,
      row.Rate,
      row.Count,
    ]),
  ).toEqual([
    ['Alder', 5.3, 10],
    ['Birch', 4.9, 20],
  ]);
});

test('A column refusal stays cleared after a correction is undone', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, DATA.replace('Birch,4.9', 'Birch,8.1*'));
  await readAs(studio, 'Rate', 'Number');
  const notice = studio.getByRole('region', { name: 'Rate column error', exact: true });
  await expect.element(notice).toBeVisible();
  await cell(studio, 'Rate', 6).dblClick();
  const input = studio.getByRole('textbox', { name: 'Rate, row 6', exact: true });
  await input.fill('9.1');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(notice).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectCell(studio, 'Rate', 6, '8.1');
  await expect.element(notice).not.toBeInTheDocument();
});

test('A paste refusal stays cleared after a later edit is undone', async () => {
  const studio = await openData();
  await cell(studio, 'Rate', 6).click();
  await paste(await cell(studio, 'Rate', 6).findElement(), '8.1*');
  const notice = studio.getByRole('region', { name: 'Data editor' }).getByRole('status');
  await expect.element(notice.getByText("Paste didn't fit Rate", { exact: true })).toBeVisible();
  await cell(studio, 'Rate', 5).dblClick();
  const input = studio.getByRole('textbox', { name: 'Rate, row 5', exact: true });
  await input.fill('4.2');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(notice).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectCell(studio, 'Rate', 5, '3.7');
  await expect.element(notice).not.toBeInTheDocument();
});

test('Read as text fixes a rejected value used by a chart', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Rate,Value\n1*,10\n2*,20');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription(/^Change chart type to /);
  await editCell(studio, 'Rate', 1, '1');
  await editCell(studio, 'Rate', 2, '2');
  await readAs(studio, 'Rate', 'Number');
  const before = await downloadProject(studio);
  expect(before.spec.encoding.y).toMatchObject({ field: 'Rate', type: 'nominal' });
  await cell(studio, 'Rate', 2).dblClick();
  const input = studio.getByRole('textbox', { name: 'Rate, row 2', exact: true });
  await input.fill('2*');
  await studio.userEvent.keyboard('{Enter}');
  await studio
    .getByRole('group', { name: 'Rate, row 2 error', exact: true })
    .getByRole('button', { name: 'Read Rate as text', exact: true })
    .click();
  await expect.element(input).not.toBeInTheDocument();
  expect(
    (await downloadProject(studio)).source.map((row: Record<string, unknown>) => [
      row.Rate,
      row.Value,
    ]),
  ).toEqual([
    ['1', 10],
    ['2*', 20],
  ]);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Read Rate as text and edit row 2');
  await undo.click();
  expect((await downloadProject(studio)).source).toEqual(before.source);
  expect((await downloadProject(studio)).spec).toEqual(before.spec);
});

test('A plotted number keeps its editor and explains why it needs a number', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(
    studio,
    'Place,Rate,Share,Day\nAlder,5.3,12%,2024-03-01\nBirch,8.1,20%,2024-04-01',
  );
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription(/^Change chart type to /);
  await editCell(studio, 'Rate', 1, '5.5');
  const before = await downloadProject(studio);
  expect(before.chartType).toBe('line');
  expect(before.source[0].Rate).toBe(5.5);
  await cell(studio, 'Rate', 2).dblClick();
  const input = studio.getByRole('textbox', { name: 'Rate, row 2', exact: true });
  await input.fill('8.1*');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(input).toHaveValue('8.1*');
  await expect.element(input).toHaveFocus();
  await expect
    .element(input)
    .toHaveAccessibleDescription(
      "“8.1*” isn't a number. Rate is plotted as numbers, so enter a number.",
    );
  const error = studio.getByRole('group', { name: 'Rate, row 2 error', exact: true });
  await expect
    .element(error.getByRole('button', { name: 'Read Rate as text', exact: true }))
    .not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(input).not.toBeInTheDocument();
  await expectCell(studio, 'Rate', 1, '5.5');
  await expectCell(studio, 'Rate', 2, '8.1');
  expect((await downloadProject(studio)).source).toEqual(before.source);
  expect((await downloadProject(studio)).spec).toEqual(before.spec);
});

test('A refused paste into plotted numbers offers correction at the cell', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(
    studio,
    'Place,Rate,Share,Day\nAlder,5.3,12%,2024-03-01\nBirch,8.1,20%,2024-04-01',
  );
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription(/^Change chart type to /);
  const before = await downloadProject(studio);
  await cell(studio, 'Rate', 2).click();
  await paste(await cell(studio, 'Rate', 2).findElement(), '8.1*');
  const notice = studio.getByRole('region', { name: 'Data editor' }).getByRole('status');
  await expect
    .poll(() => notice.element().textContent)
    .toBe(
      "Paste didn't fit Rate“8.1*” in row 2 isn't a number. Rate is plotted as numbers, so enter a number.Show the cell",
    );
  await expect
    .element(notice.getByRole('button', { name: 'Read Rate as text', exact: true }))
    .not.toBeInTheDocument();
  await notice.getByRole('button', { name: 'Show the cell', exact: true }).click();
  await expect.element(cell(studio, 'Rate', 2)).toHaveFocus();
  await paste(await cell(studio, 'Rate', 2).findElement(), '9.5');
  await expect.element(notice).not.toBeInTheDocument();
  expect((await downloadProject(studio)).source).toEqual([
    before.source[0],
    { ...before.source[1], Rate: 9.5 },
  ]);
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Edit Rate, row 2');
});
