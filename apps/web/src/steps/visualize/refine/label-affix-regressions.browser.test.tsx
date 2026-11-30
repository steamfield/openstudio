/** Refused affixes can be retried by restoring their saved text. */

import { MAX_PROJECT_BYTES, serializeProject } from '@openstudio/core/project';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';

function projectNearSizeLimit() {
  const project = authored(
    'bar',
    (chart) => {
      chart.labels = { prefix: '$', suffix: 'bn' };
    },
    'company,revenue,memo\nAcme,20,\nBeta,30,\nCore,40,',
  );
  // A large unused source column leaves room for the saved affixes but not the new one.
  const remaining = MAX_PROJECT_BYTES - new Blob([serializeProject(project)]).size;
  const memo = 'x'.repeat(Math.floor((remaining - 128) / 2));
  project.source[0].memo = memo;
  project.spec.data[0].memo = memo;
  return project;
}

test.each(['Prefix', 'Suffix'])('restoring the saved %s clears a refused affix', async (label) => {
  const studio = await renderStudio({ project: projectNearSizeLimit() });
  const labels = studio.getByRole('group', { name: /^Labels/ });
  const field = labels.getByRole('textbox', { name: label, exact: true });
  const saved = label === 'Prefix' ? '$' : 'bn';
  await expect.element(field).toHaveValue(saved);
  await field.fill('x'.repeat(256));
  await studio.userEvent.keyboard('{Enter}');
  const alert = labels.getByRole('alert');
  await expect
    .element(alert)
    .toHaveTextContent('This project exceeds 20 MB. Reduce the source data before saving.');
  await expect.element(field).toHaveAttribute('aria-invalid', 'true');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await field.fill(saved);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(alert).not.toBeInTheDocument();
  await expect.element(field).toHaveValue(saved);
  await expect.element(field).not.toHaveAttribute('aria-invalid', 'true');
  await expect
    .element(
      labels.getByRole('textbox', {
        name: label === 'Prefix' ? 'Suffix' : 'Prefix',
        exact: true,
      }),
    )
    .toHaveValue(label === 'Prefix' ? 'bn' : '$');
});

test.each([
  'Prefix',
  'Suffix',
])('an unchanged sibling cannot dismiss a refused %s', async (label) => {
  const studio = await renderStudio({ project: projectNearSizeLimit() });
  const labels = studio.getByRole('group', { name: /^Labels/ });
  const field = labels.getByRole('textbox', { name: label, exact: true });
  const sibling = labels.getByRole('textbox', {
    name: label === 'Prefix' ? 'Suffix' : 'Prefix',
    exact: true,
  });
  const rejected = 'x'.repeat(256);
  await field.fill(rejected);
  await studio.userEvent.keyboard('{Enter}');
  const alert = labels.getByRole('alert');
  await expect
    .element(alert)
    .toHaveTextContent('This project exceeds 20 MB. Reduce the source data before saving.');
  await sibling.click();
  await studio.userEvent.tab();
  await expect
    .element(alert)
    .toHaveTextContent('This project exceeds 20 MB. Reduce the source data before saving.');
  await expect.element(field).toHaveValue(rejected);
  await expect.element(sibling).toHaveValue(label === 'Prefix' ? 'bn' : '$');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await field.fill(label === 'Prefix' ? '$' : 'bn');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(alert).not.toBeInTheDocument();
});
