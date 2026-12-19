import { GridList, GridListItem } from 'react-aria-components';
import './studio';
/** Exercises shared browser actions against accessible inspector controls. */
import { useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { Button, Section, Segmented, TextField } from '../ui';
import { addTypedNote, annotationList, annotationRow, openAddWithValues } from './annotate-step';

test.each(['Text', 'Range', 'Line'] as const)(
  'shared actions fill and submit a %s draft without closing the disclosure',
  async (initial) => {
    onTestFinished(cleanup);
    const submitted = vi.fn();
    function Form() {
      const [kind, setKind] = useState<'Text' | 'Range' | 'Line'>('Text');
      const [anchors, setAnchors] = useState(['', '']);
      const [text, setText] = useState('');
      const names =
        kind === 'Text'
          ? ['Anchor year', 'Anchor revenue']
          : kind === 'Range'
            ? ['Range start year', 'Range end year']
            : ['Line value'];
      return (
        <>
          <TextField label="Text" value="Selected text" onChange={() => {}} />
          <TextField label="Label" value="Selected label" onChange={() => {}} />
          <TextField label="Anchor year" value="2019" onChange={() => {}} />
          <Section title="Add with values" defaultExpanded={false}>
            <Segmented
              label="Note type"
              options={(['Text', 'Range', 'Line'] as const).map((value) => ({
                value,
                label: value,
              }))}
              value={kind}
              onChange={setKind}
            />
            {names.map((label, index) => (
              <TextField
                key={label}
                label={label}
                value={anchors[index] ?? ''}
                onChange={(value) =>
                  setAnchors((old) =>
                    old.map((anchor, position) => (position === index ? value : anchor)),
                  )
                }
              />
            ))}
            <TextField label={kind === 'Text' ? 'Text' : 'Label'} value={text} onChange={setText} />
            <Button
              onPress={() => submitted({ kind, anchors: anchors.slice(0, names.length), text })}
            >
              {kind === 'Text' ? 'Add note' : kind === 'Range' ? 'Add range' : 'Add line'}
            </Button>
          </Section>
        </>
      );
    }
    const view = await render(<Form />);
    const studio = { ...view, userEvent };
    await openAddWithValues(studio);
    await openAddWithValues(studio);
    await expect
      .element(studio.getByRole('button', { name: 'Add with values', exact: true }))
      .toHaveAttribute('aria-expanded', 'true');
    const anchors = initial === 'Line' ? ['300'] : ['2020', '2021'];
    await addTypedNote(studio, { kind: initial, anchors, text: 'Peak' });
    expect(submitted.mock.calls).toEqual([[{ kind: initial, anchors, text: 'Peak' }]]);
  },
);
test('row lookup escapes labels and stays inside the annotations grid', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <>
      <GridList aria-label="Annotations">
        <GridListItem id="peak" textValue="Peak [1], Text">
          Peak [1], Text
        </GridListItem>
        <GridListItem id="near" textValue="Peak 1, Text">
          Peak 1, Text
        </GridListItem>
      </GridList>
      <GridList aria-label="Other">
        <GridListItem id="peak" textValue="Peak [1], Text">
          Other
        </GridListItem>
      </GridList>
    </>,
  );
  const studio = { ...view, userEvent };
  await expect.element(annotationList(studio)).toHaveAccessibleName('Annotations');
  await expect.element(annotationRow(studio, 'Peak [1]')).toHaveTextContent('Peak [1], Text');
});
