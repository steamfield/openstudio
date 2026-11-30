import { expect, test } from 'vitest';
import { paste } from '../../../test/clipboard';
import { renderStudio } from '../../../test/studio';
import { readDocument } from '../../../test/visualize-step';

test('multiline text is normalized when committed', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  for (const name of ['Description', 'Notes', 'Alt text']) {
    await studio.getByRole('textbox', { name, exact: true }).fill('First\r\nSecond');
    await studio.userEvent.tab();
  }
  expect(await readDocument(studio)).toMatchObject({
    chrome: { subtitle: 'First\nSecond', footer: 'First\nSecond' },
    a11y: { description: 'First\nSecond' },
  });
});

test('pasted line breaks in single-line fields become spaces', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  for (const name of ['Title', 'Source name', 'Byline']) {
    const field = studio.getByRole('textbox', { name, exact: true });
    await field.fill('');
    const element = await field.findElement();
    element.focus();
    await paste(element, 'First\r\nSecond\nThird');
    await studio.userEvent.tab();
  }
  expect(await readDocument(studio)).toMatchObject({
    chrome: {
      title: 'First Second Third',
      source: 'First Second Third',
      byline: 'First Second Third',
    },
  });
});

test('whitespace alt text resets the field to its automatic placeholder', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  await expect.element(alt).toHaveValue('');
  await alt.fill('   ');
  await studio.userEvent.tab();
  await expect.element(alt).toHaveValue('');
});
