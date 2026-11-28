import { expect, test } from 'vitest';
import { renderStudio } from '../test/studio';
import { documentTrigger, renameDocument, SAMPLE_TITLE } from './document-menu.browser';

test('Shift+Cmd/Ctrl+Z redoes a change undone outside a text field', async () => {
  const studio = await renderStudio();
  await renameDocument(studio, 'Keyboard title');
  const trigger = documentTrigger(studio);
  (await trigger.findElement()).focus();
  await studio.userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}');
  await expect.element(trigger).toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);
  await studio.userEvent.keyboard('{Shift>}{ControlOrMeta>}z{/ControlOrMeta}{/Shift}');
  await expect.element(trigger).toHaveAccessibleName('Keyboard title, document menu');
});

test('Cmd/Ctrl+Z in a text field leaves the document history alone', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await renameDocument(studio, 'Keyboard title');
  await studio.getByRole('textbox', { name: 'Title', exact: true }).click();
  await studio.userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}');
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName('Keyboard title, document menu');
});

test('Cmd/Ctrl+Z in a dialog leaves the document history alone', async () => {
  const studio = await renderStudio();
  await renameDocument(studio, 'Keyboard title');
  const trigger = documentTrigger(studio);
  await trigger.click();
  await studio.getByRole('dialog').getByRole('button', { name: 'View JSON', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  (await dialog.getByRole('button', { name: 'Download JSON', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(trigger).toHaveAccessibleName('Keyboard title, document menu');
});
