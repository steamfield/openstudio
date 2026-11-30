/** New-chart intake failures and page pastes preserve the opening suggestion lifecycle. */

import { expect, test } from 'vitest';
import { downloadProject } from '../test/data-step';
import { renderStudio } from '../test/studio';

test('an unsupported dropped file shows a refusal and the next paste still starts a chart', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const chooser = await studio.getByRole('button', { name: 'Choose a file' }).findElement();
  const transfer = new DataTransfer();
  transfer.items.add(new File(['not a dataset'], 'notes.txt', { type: 'text/plain' }));
  chooser.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: transfer }));
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Could not create the chartChoose a CSV, TSV, XLSX or JSON file.');
  expect(location.hash).toBe('#/new');
  await studio.getByRole('textbox', { name: 'Or paste data' }).fill('region,sales\nWest,2\nEast,3');
  await studio.getByRole('button', { name: 'Create chart' }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Change chart type to Bar');
  expect((await downloadProject(studio)).chartType).toBe('bar');
});

test('a page paste consumes its flag, preserves other history keys and adds only one undo step', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const clipboard = new DataTransfer();
  clipboard.setData('text/plain', 'region,sales\nWest,2\nEast,3');
  window.addEventListener(
    'hashchange',
    () => {
      history.replaceState({ ...history.state, intake: 'page-paste' }, '');
    },
    { once: true },
  );
  document.body.dispatchEvent(
    new ClipboardEvent('paste', { bubbles: true, clipboardData: clipboard }),
  );
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Bar');
  expect(history.state?.firstSuggestion).toBeUndefined();
  expect(history.state?.intake).toBe('page-paste');
  expect((await downloadProject(studio)).chartType).toBe('bar');
  await undo.click();
  expect((await downloadProject(studio)).chartType).toBe('table');
  await expect.element(undo).toBeDisabled();
});
