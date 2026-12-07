import { useState } from 'react';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { start } from '../../docs-demos/make-the-chart/choose-a-chart-type/choose-a-chart-type-project';
import { type DesignQuestion, galleryOf } from '../../lib/studio-chart-gallery';
import { SuggestionRow } from './SuggestionRow';

function Suggestions() {
  const [question, setQuestion] = useState<DesignQuestion>();
  const [selected, setSelected] = useState('line');
  return (
    <>
      <SuggestionRow
        question={question}
        onQuestion={setQuestion}
        tiles={galleryOf(start(), question).suggestions}
        selected={selected}
        onSelect={setSelected}
      />
      <output aria-label="Chosen type">{selected}</output>
    </>
  );
}
it('uses the editor’s question names to narrow real suggestions and lets a reader choose one', async () => {
  const view = await render(<Suggestions />);
  await view
    .getByRole('button', { name: 'Anything What do you want to show?', exact: true })
    .click();
  expect(
    view
      .getByRole('option')
      .elements()
      .map((element) => element.textContent),
  ).toEqual([
    'Anything',
    'Comparison',
    'Change over time',
    'Distribution',
    'Parts of a whole',
    'Relationship',
  ]);
  await view.getByRole('option', { name: 'Relationship', exact: true }).click();
  const grid = view.getByRole('grid', { name: 'Suggested for your data' });
  expect(
    grid
      .getByRole('row')
      .elements()
      .map((element) => element.getAttribute('aria-label')),
  ).toEqual(['Scatter']);
  await grid.getByRole('row', { name: 'Scatter', exact: true }).click();
  await expect
    .element(view.getByRole('status', { name: 'Chosen type' }))
    .toHaveTextContent('point');
});
