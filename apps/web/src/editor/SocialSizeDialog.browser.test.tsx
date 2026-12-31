/**
 * Drives the personal size dialog with the real browser storage behind it: creating, renaming,
 * resizing, copying and deleting sizes, field refusals, another tab's change, a full storage
 * quota and a stored list with unreadable entries. The dialog is mounted alone under a parent that
 * opens it from a button, as the toolbar and Publish do.
 */
import '../styles/app.css';
import type { SocialTarget } from '@openstudio/core/social-sizes';
import { SOCIAL_TARGETS } from '@openstudio/core/social-sizes';
import { useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { SocialSizeDialog, type SocialSizeDialogProps } from './SocialSizeDialog';
import { SOCIAL_PRESETS_KEY } from './state/social-presets';

const PORTRAIT = SOCIAL_TARGETS[0] as SocialTarget;
const NEWSLETTER: SocialTarget = {
  id: 'custom:0b5e2a8c-6f1d-4c3e-9a7b-1d2e3f4a5b6c',
  name: 'Weekend newsletter',
  width: 1600,
  height: 900,
  recipe: 'custom-v1',
};
const BANNER: SocialTarget = {
  id: 'custom:7c1f9e40-2b3a-4d5e-8f60-718293a4b5c6',
  name: 'Site banner',
  width: 1920,
  height: 640,
  recipe: 'custom-v1',
};
const FRESH_ID = expect.stringMatching(
  /^custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
);

type Outcome = { saved: SocialTarget } | { deleted: string };

function store(...sizes: SocialTarget[]): void {
  localStorage.setItem(
    SOCIAL_PRESETS_KEY,
    JSON.stringify({
      version: 1,
      sizes: sizes.map(({ id, name, width, height }) => ({ id, name, width, height })),
    }),
  );
}

function stored(): unknown {
  const raw = localStorage.getItem(SOCIAL_PRESETS_KEY);
  return raw === null ? null : JSON.parse(raw);
}

/** Opens the dialog from a button, closes it on any callback and records what it reported. */
async function openDialog(mode: SocialSizeDialogProps['mode'], target: SocialTarget) {
  onTestFinished(async () => {
    await cleanup();
    localStorage.removeItem(SOCIAL_PRESETS_KEY);
  });
  await page.viewport(1280, 900);
  const outcomes: Outcome[] = [];
  function Parent() {
    const [isOpen, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Manage size
        </button>
        {isOpen && (
          <SocialSizeDialog
            mode={mode}
            target={target}
            onClose={() => setOpen(false)}
            onSave={(saved) => {
              outcomes.push({ saved });
              setOpen(false);
            }}
            onDelete={(deleted) => {
              outcomes.push({ deleted });
              setOpen(false);
            }}
          />
        )}
      </>
    );
  }
  const view = await render(<Parent />);
  const trigger = view.getByRole('button', { name: 'Manage size', exact: true });
  await trigger.click();
  const dialog = view.getByRole('dialog');
  await expect.element(dialog).toBeVisible();
  const field = (name: string) => dialog.getByRole('textbox', { name, exact: true });
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  return { view, dialog, trigger, field, button, outcomes };
}

test('a new size starts from the current frame and is saved under a fresh ID', async () => {
  const { dialog, field, button, trigger, outcomes } = await openDialog('new', PORTRAIT);
  await expect.element(dialog.getByRole('heading', { name: 'New size' })).toBeVisible();
  await expect.element(field('Name')).toHaveFocus();
  await expect.element(field('Name')).toHaveValue('');
  await expect.element(field('Width')).toHaveValue('1080');
  await expect.element(field('Height')).toHaveValue('1350');
  await expect.element(dialog.getByText('4:5', { exact: true })).toBeVisible();

  await field('Name').fill('  Weekend   newsletter ');
  await field('Width').fill('1600');
  await field('Height').fill('900');
  await expect.element(dialog.getByText('16:9', { exact: true })).toBeVisible();
  await button('Save size').click();

  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
  const created = { id: FRESH_ID, name: 'Weekend newsletter', width: 1600, height: 900 };
  expect(outcomes).toEqual([{ saved: { ...created, recipe: 'custom-v1' } }]);
  expect(stored()).toEqual({ version: 1, sizes: [created] });
});

test('fields that cannot be saved show why and move focus to the first one', async () => {
  const { dialog, field, button, outcomes } = await openDialog('new', PORTRAIT);
  await field('Width').fill('12a');
  await field('Height').fill('2401');
  await button('Save size').click();

  await expect.element(field('Name')).toHaveFocus();
  const alerts = dialog.getByRole('alert');
  await expect
    .poll(() => alerts.elements().map((alert) => alert.textContent))
    .toEqual([
      'Enter a name for this size.',
      'Use whole pixels from 320 to 2400.',
      'Use whole pixels from 320 to 2400.',
    ]);
  await expect.element(dialog.getByText('Enter both sides', { exact: true })).toBeVisible();

  await field('Name').fill('Wide');
  await field('Width').fill('1200');
  await button('Save size').click();
  await expect.element(field('Height')).toHaveFocus();
  expect(outcomes).toEqual([]);
  expect(stored()).toBeNull();
});

test('a name already used by a standard or saved size is refused whatever its case', async () => {
  store(NEWSLETTER);
  const { dialog, field, button, outcomes } = await openDialog('new', PORTRAIT);
  await field('Name').fill('INSTAGRAM  square');
  await button('Save size').click();
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('“INSTAGRAM square” is already a size. Choose another name.');

  await field('Name').fill('weekend newsletter');
  await button('Save size').click();
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('“weekend newsletter” is already a size. Choose another name.');
  expect(outcomes).toEqual([]);
  expect(stored()).toEqual({ version: 1, sizes: [NEWSLETTER].map(withoutRecipe) });
});

function withoutRecipe({ id, name, width, height }: SocialTarget) {
  return { id, name, width, height };
}

test('renaming a saved size keeps its ID and place in the list', async () => {
  store(NEWSLETTER, BANNER);
  const { field, button, outcomes } = await openDialog('edit', NEWSLETTER);
  await field('Name').fill('Sunday newsletter');
  await button('Save size').click();

  const renamed = { ...NEWSLETTER, name: 'Sunday newsletter' };
  expect(outcomes).toEqual([{ saved: renamed }]);
  expect(stored()).toEqual({ version: 1, sizes: [renamed, BANNER].map(withoutRecipe) });
});

test('changing the pixels of a saved size saves a new size and leaves the original', async () => {
  store(NEWSLETTER);
  const { dialog, field, button, outcomes } = await openDialog('edit', NEWSLETTER);
  await field('Height').fill('1000');
  await expect
    .element(
      dialog.getByText(
        'Changing the pixels saves a new size. “Weekend newsletter” stays as it is.',
      ),
    )
    .toBeVisible();
  await button('Save as new size').click();
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('“Weekend newsletter” is already a size. Choose another name.');

  await field('Name').fill('Weekend newsletter tall');
  await button('Save as new size').click();
  const created = { id: FRESH_ID, name: 'Weekend newsletter tall', width: 1600, height: 1000 };
  expect(outcomes).toEqual([{ saved: { ...created, recipe: 'custom-v1' } }]);
  expect(stored()).toEqual({ version: 1, sizes: [withoutRecipe(NEWSLETTER), created] });
});

test("a chart's own size is copied to this browser under its ID while the ID is free", async () => {
  const { dialog, button, outcomes } = await openDialog('copy', NEWSLETTER);
  await expect
    .element(dialog.getByRole('heading', { name: 'Save size for other charts' }))
    .toBeVisible();
  await expect
    .element(
      dialog.getByText(
        'This chart keeps its own copy. Saving adds it to your sizes for other charts.',
      ),
    )
    .toBeVisible();
  await button('Save size').click();

  expect(outcomes).toEqual([{ saved: NEWSLETTER }]);
  expect(stored()).toEqual({ version: 1, sizes: [withoutRecipe(NEWSLETTER)] });
});

test("a chart's size whose ID this browser already uses is copied as a new size", async () => {
  const resized = { ...NEWSLETTER, name: 'Weekend wide', width: 2000 };
  store(resized);
  const { dialog, button, outcomes } = await openDialog('copy', NEWSLETTER);
  await expect
    .element(
      dialog.getByText(
        'This chart keeps its own copy. This browser already has a size with its ID, so the copy is saved as a new size.',
      ),
    )
    .toBeVisible();
  await button('Save size').click();

  const copy = { id: FRESH_ID, name: 'Weekend newsletter', width: 1600, height: 900 };
  expect(outcomes).toEqual([{ saved: { ...copy, recipe: 'custom-v1' } }]);
  expect(stored()).toEqual({ version: 1, sizes: [withoutRecipe(resized), copy] });
});

test('deleting asks first, Keep size returns to Delete size, and confirming removes it', async () => {
  store(NEWSLETTER, BANNER);
  const { dialog, button, outcomes } = await openDialog('edit', NEWSLETTER);
  await button('Delete size').click();
  await expect
    .element(
      dialog.getByText(
        'Delete “Weekend newsletter” from this browser? Charts with adjustments for it keep their own copy.',
      ),
    )
    .toBeVisible();
  await expect.element(button('Keep size')).toHaveFocus();
  await button('Keep size').click();
  await expect.element(button('Delete size')).toHaveFocus();
  expect(stored()).toEqual({ version: 1, sizes: [NEWSLETTER, BANNER].map(withoutRecipe) });

  await button('Delete size').click();
  await button('Delete size').click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(outcomes).toEqual([{ deleted: NEWSLETTER.id }]);
  expect(stored()).toEqual({ version: 1, sizes: [withoutRecipe(BANNER)] });
});

test('a size another tab changes while it is open can no longer be saved or deleted', async () => {
  store(NEWSLETTER);
  const { dialog, field, button, outcomes } = await openDialog('edit', NEWSLETTER);
  await field('Name').fill('Sunday newsletter');
  const elsewhere = { ...NEWSLETTER, name: 'Renamed elsewhere' };
  store(elsewhere);
  window.dispatchEvent(new StorageEvent('storage', { key: SOCIAL_PRESETS_KEY }));

  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      '“Weekend newsletter” changed in another tab. Close this dialog and open the size again.',
    );
  await expect.element(button('Save size')).toBeDisabled();
  await expect.element(button('Delete size')).toBeDisabled();
  await userEvent.keyboard('{Enter}');
  expect(outcomes).toEqual([]);
  expect(stored()).toEqual({ version: 1, sizes: [withoutRecipe(elsewhere)] });
});

test('a full storage keeps a new size on this page with a warning until a later save stores both', async () => {
  const setItem = Storage.prototype.setItem;
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    if (this === localStorage && key === SOCIAL_PRESETS_KEY)
      throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
    return setItem.call(this, key, value);
  });
  onTestFinished(() => full.mockRestore());
  const first = await openDialog('new', PORTRAIT);
  await first.field('Name').fill('Weekend newsletter');
  await first.button('Save size').click();
  expect(first.outcomes).toEqual([
    {
      saved: {
        id: FRESH_ID,
        name: 'Weekend newsletter',
        width: 1080,
        height: 1350,
        recipe: 'custom-v1',
      },
    },
  ]);
  expect(stored()).toBeNull();

  await first.trigger.click();
  const warning =
    'Browser storage is full, so size changes are kept until you reload this page. Free up browser storage to keep them.';
  await expect.element(first.dialog.getByRole('status')).toHaveTextContent(warning);
  await first.field('Name').fill('Weekend newsletter');
  await first.button('Save size').click();
  await expect
    .element(first.dialog.getByRole('alert'))
    .toHaveTextContent('“Weekend newsletter” is already a size. Choose another name.');

  full.mockRestore();
  await first.field('Name').fill('Site banner');
  await first.button('Save size').click();
  expect(stored()).toEqual({
    version: 1,
    sizes: [
      { id: FRESH_ID, name: 'Weekend newsletter', width: 1080, height: 1350 },
      { id: FRESH_ID, name: 'Site banner', width: 1080, height: 1350 },
    ],
  });
  await first.trigger.click();
  await expect.element(first.field('Name')).toHaveFocus();
  expect(first.dialog.getByRole('status').elements()).toEqual([]);
});

test('unreadable saved entries are left out and disclosed while valid ones stay', async () => {
  localStorage.setItem(
    SOCIAL_PRESETS_KEY,
    JSON.stringify({
      version: 1,
      sizes: [withoutRecipe(NEWSLETTER), { ...withoutRecipe(BANNER), width: '1920' }],
    }),
  );
  const { dialog, field, button } = await openDialog('new', PORTRAIT);
  await expect
    .element(dialog.getByRole('status'))
    .toHaveTextContent('1 saved size could not be read and is left out.');
  await field('Name').fill('Weekend newsletter');
  await button('Save size').click();
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('“Weekend newsletter” is already a size. Choose another name.');
});
