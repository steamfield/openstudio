import { expect, test } from 'vitest';
import { newProject } from '../../../core/project';
import { paste } from '../../../test/clipboard';
import { run } from '../../../test/fixtures/operation-assertions';
import { rates } from '../../../test/fixtures/phase-3-projects';
import { renderStudio } from '../../../test/studio';
import { readDocument } from '../../../test/visualize-step';

test('range ends must increase on numeric and date axes', () => {
  for (const [axis, start, end] of [
    ['y', '100', '100'],
    ['y', '300', '100'],
    ['x', '2021-01-01', '2021-01-01'],
    ['x', '2022-01-01', '2021-01-01'],
  ]) {
    expect(
      run(newProject(rates), 'annotation.add', {
        draft: { kind: 'range', axis, x: '', y: '', start, end, text: '' },
      }),
    ).toMatchObject({
      ok: false,
      reason: 'input',
      message: 'The range has to end after it starts.',
    });
  }
});

test('range ends on a categorical axis keep their entered order', () => {
  const project = newProject({
    ...rates,
    encoding: { ...rates.encoding, x: { field: 'Year', type: 'ordinal' } },
  });
  const result = run(project, 'annotation.add', {
    draft: { kind: 'range', axis: 'x', x: '', y: '', start: 'Z', end: 'A', text: '' },
  });
  expect(result).toMatchObject({
    ok: true,
    project: {
      spec: { annotations: [{ id: 'phase-3-id', type: 'range', x1: 'Z', x2: 'A', label: '' }] },
    },
  });
});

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

test('alt text is trimmed and whitespace clears the legacy description', () => {
  const project = newProject({ ...rates, description: 'Legacy' });
  const written = run(project, 'text.setAltText', { text: '  Sales  ' });
  expect(written).toMatchObject({
    ok: true,
    label: 'Set the alt text',
    project: { spec: { a11y: { description: 'Sales' } } },
  });
  const cleared = run(project, 'text.setAltText', { text: '  \n  ' });
  expect(cleared).toMatchObject({ ok: true, label: 'Use automatic alt text' });
  if (cleared.ok) expect(cleared.project.spec).toEqual(rates);
});

test('whitespace alt text resets the field to its automatic placeholder', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  await expect.element(alt).toHaveValue('');
  await alt.fill('   ');
  await studio.userEvent.tab();
  await expect.element(alt).toHaveValue('');
});
