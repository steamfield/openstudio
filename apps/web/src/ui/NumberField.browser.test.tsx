/** Optional number fields expose automatic values and explicit validity. */
import '../styles/app.css';
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { Field } from './Field';
import { NumberField } from './NumberField';

test('an empty optional number shows its placeholder and overrides Field invalid state', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <Field label="Range" error="Invalid range">
      <NumberField
        label="Minimum"
        value={null}
        onChange={() => {}}
        placeholder="200"
        isInvalid={false}
      />
      <NumberField label="Maximum" value={null} onChange={() => {}} placeholder="600" />
      <NumberField label="Ticks" value={null} onChange={() => {}} isInvalid />
    </Field>,
  );
  await expect
    .element(view.getByRole('textbox', { name: 'Minimum', exact: true }))
    .toHaveAttribute('placeholder', '200');
  await expect
    .element(view.getByRole('textbox', { name: 'Minimum', exact: true }))
    .not.toHaveAttribute('aria-invalid', 'true');
  await expect
    .element(view.getByRole('textbox', { name: 'Maximum', exact: true }))
    .toHaveAttribute('aria-invalid', 'true');
  await expect
    .element(view.getByRole('textbox', { name: 'Ticks', exact: true }))
    .toHaveAttribute('aria-invalid', 'true');
});
