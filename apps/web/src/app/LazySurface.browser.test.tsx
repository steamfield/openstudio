/** Exercises optional surfaces with loader inputs and the real React boundaries. */

import '../styles/app.css';
import { type ComponentType, useState } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { Button } from '../ui';
import { LazySurface } from './LazySurface';
import { RouteBoundary } from './RouteBoundary';

const FAILED = 'This part of the editor did not load. Check your connection and try again.';
const FAILED_NOTICE =
  /^This part of the editor did not load\. Check your connection and try again\.Try again$/;

function Panel({ title }: { title: string }) {
  const [message, setMessage] = useState('Ready');
  return (
    <section aria-label={title}>
      <output>{message}</output>
      <Button onPress={() => setMessage('Edited')}>Edit surface</Button>
    </section>
  );
}

function Host({ children }: { children: React.ReactNode }) {
  return (
    <RouteBoundary>
      <label>
        Chart title
        <input defaultValue="My chart" />
      </label>
      {children}
    </RouteBoundary>
  );
}

function prepare() {
  onTestFinished(cleanup);
}

test('a pending import shows quiet loading text, then its surface and props', async () => {
  prepare();
  const pending = Promise.withResolvers<{ default: typeof Panel }>();
  const view = await render(
    <Host>
      <LazySurface load={() => pending.promise} props={{ title: 'Assistant' }} />
    </Host>,
  );
  await expect.element(view.getByRole('status')).toMatchTextContent(/^Loading$/);
  await expect.element(view.getByRole('region', { name: 'Assistant' })).not.toBeInTheDocument();
  pending.resolve({ default: Panel });
  await expect
    .element(view.getByRole('region', { name: 'Assistant' }))
    .toMatchTextContent(/^ReadyEdit surface$/);
  await expect.element(view.getByText('Loading', { exact: true })).not.toBeInTheDocument();
  await expect.element(view.getByRole('textbox', { name: 'Chart title' })).toHaveValue('My chart');
});

test('a supplied fallback stays visible until the import resolves', async () => {
  prepare();
  const pending = Promise.withResolvers<{ default: typeof Panel }>();
  const view = await render(
    <LazySurface
      load={() => pending.promise}
      props={{ title: 'Suggestions' }}
      fallback={<output>Opening suggestions</output>}
    />,
  );
  await expect.element(view.getByRole('status')).toMatchTextContent(/^Opening suggestions$/);
  pending.resolve({ default: Panel });
  await expect
    .element(view.getByRole('region', { name: 'Suggestions' }))
    .toMatchTextContent(/^ReadyEdit surface$/);
  await expect
    .element(view.getByText('Opening suggestions', { exact: true }))
    .not.toBeInTheDocument();
});

test('Try again retries a rejected import without replacing the surrounding editor', async () => {
  prepare();
  let failed = false;
  const load = async () => {
    if (!failed) {
      failed = true;
      throw new TypeError('Failed to fetch dynamically imported module');
    }
    return { default: Panel };
  };
  const view = await render(
    <Host>
      <LazySurface load={load} props={{ title: 'Assistant' }} />
    </Host>,
  );
  await expect.element(view.getByRole('status')).toMatchTextContent(FAILED_NOTICE);
  const title = view.getByRole('textbox', { name: 'Chart title' });
  await title.fill('Unsaved title');
  await view.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect
    .element(view.getByRole('region', { name: 'Assistant' }))
    .toMatchTextContent(/^ReadyEdit surface$/);
  await expect.element(view.getByText(FAILED, { exact: true })).not.toBeInTheDocument();
  await expect.element(title).toHaveValue('Unsaved title');
});

test('repeated import failures keep a local retry notice and leave editing usable', async () => {
  prepare();
  const load = async (): Promise<{ default: typeof Panel }> => {
    throw new Error('Offline');
  };
  const view = await render(
    <Host>
      <LazySurface load={load} props={{ title: 'Assistant' }} />
    </Host>,
  );
  await expect.element(view.getByRole('status')).toMatchTextContent(FAILED_NOTICE);
  const title = view.getByRole('textbox', { name: 'Chart title' });
  await title.fill('Unsaved title');
  await view.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(view.getByRole('status')).toMatchTextContent(FAILED_NOTICE);
  await expect.element(title).toHaveValue('Unsaved title');
  await title.fill('Still editing');
  await expect.element(title).toHaveValue('Still editing');
  await expect.element(view.getByRole('region', { name: 'Assistant' })).not.toBeInTheDocument();
});

test('a render bug reaches route recovery even if its message resembles an import error', async () => {
  prepare();
  function Broken(): never {
    throw new TypeError('Failed to fetch dynamically imported module');
  }
  const view = await render(
    <Host>
      <LazySurface load={async () => ({ default: Broken })} props={{}} />
    </Host>,
  );
  await expect
    .element(view.getByRole('heading', { name: 'Something went wrong on this page' }))
    .toBeVisible();
  await expect
    .element(view.getByText('Your saved charts are safe. Go back to the library or reload.'))
    .toBeVisible();
  await expect.element(view.getByText(FAILED, { exact: true })).not.toBeInTheDocument();
  await expect.element(view.getByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
});

test('a stable loader preserves surface state across prop updates and a new loader replaces it', async () => {
  prepare();
  const load = async () => ({ default: Panel });
  const view = await render(<LazySurface load={load} props={{ title: 'Assistant' }} />);
  await view.getByRole('button', { name: 'Edit surface' }).click();
  await expect.element(view.getByRole('status')).toMatchTextContent(/^Edited$/);
  await view.rerender(<LazySurface load={load} props={{ title: 'Updated assistant' }} />);
  await expect
    .element(view.getByRole('region', { name: 'Updated assistant' }))
    .toMatchTextContent(/^EditedEdit surface$/);
  function Suggestions({ title }: { title: string }) {
    return <Panel title={title} />;
  }
  const replacement = async (): Promise<{ default: ComponentType<{ title: string }> }> => ({
    default: Suggestions,
  });
  await view.rerender(<LazySurface load={replacement} props={{ title: 'Suggestions' }} />);
  await expect
    .element(view.getByRole('region', { name: 'Suggestions' }))
    .toMatchTextContent(/^ReadyEdit surface$/);
});

test('changing the loader clears a failed import and shows the replacement surface', async () => {
  prepare();
  const loadA = async (): Promise<{ default: typeof Panel }> => {
    throw new Error('Assistant import failed');
  };
  const loadB = async () => ({ default: Panel });
  const view = await render(<LazySurface load={loadA} props={{ title: 'Assistant' }} />);
  await expect.element(view.getByRole('status')).toMatchTextContent(FAILED_NOTICE);
  await view.rerender(<LazySurface load={loadB} props={{ title: 'Suggestions' }} />);
  await expect
    .element(view.getByRole('region', { name: 'Suggestions' }))
    .toMatchTextContent(/^ReadyEdit surface$/);
  await expect.element(view.getByText(FAILED, { exact: true })).not.toBeInTheDocument();
  await expect.element(view.getByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
});
