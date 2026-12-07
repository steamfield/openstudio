import { useState } from 'react';
import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { EMPTY_RECIPE, RecipeList } from './RecipeList';

it('names the step in each action and returns to the source-rows explanation after removal', async () => {
  const label = 'Filtered: Trips ≥ 60';
  function Example() {
    const [steps, setSteps] = useState([{ id: 'filter', label }]);
    return (
      <RecipeList
        steps={steps}
        onRemove={(id) => setSteps(steps.filter((step) => step.id !== id))}
      />
    );
  }
  await render(<Example />);
  await expect
    .element(page.getByRole('list', { name: 'Recipe steps' }))
    .toHaveTextContent(`${label}Move upMove downRemove`);
  await expect.element(page.getByRole('button', { name: `Move “${label}” up` })).toBeDisabled();
  await expect.element(page.getByRole('button', { name: `Move “${label}” down` })).toBeDisabled();
  await page.getByRole('button', { name: `Remove “${label}”` }).click();
  await expect.element(page.getByRole('list', { name: 'Recipe steps' })).not.toBeInTheDocument();
  await expect.element(page.getByText(EMPTY_RECIPE, { exact: true })).toBeVisible();
});
