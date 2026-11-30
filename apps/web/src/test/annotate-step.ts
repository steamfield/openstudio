/** Browser actions shared by annotation journeys. */
import type { Studio } from './visualize-step';

/** Opens the typed note disclosure without closing an open draft. @throws {Error} When the disclosure is absent. */
export async function openAddWithValues(studio: Studio): Promise<void> {
  const head = studio.getByRole('button', { name: 'Add with values', exact: true });
  if ((await head.findElement()).getAttribute('aria-expanded') === 'false') await head.click();
}

/** Adds a typed note using its anchor inputs in document order. @throws {Error} When a required control is absent. */
export async function addTypedNote(
  studio: Studio,
  draft: { kind: 'Text' | 'Range' | 'Line'; anchors: string[]; text: string },
): Promise<void> {
  await openAddWithValues(studio);
  const form = studio.getByRole('group', { name: 'Add with values', exact: true });
  const kind = form
    .getByRole('radiogroup', { name: 'Note type', exact: true })
    .getByRole('radio', { name: draft.kind, exact: true });
  (await kind.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  const anchors = form.getByRole('textbox', {
    name: /^(Anchor |Range start |Range end |Line value$)/,
  });
  for (const [index, value] of draft.anchors.entries()) await anchors.nth(index).fill(value);
  await form
    .getByRole('textbox', { name: draft.kind === 'Text' ? 'Text' : 'Label', exact: true })
    .fill(draft.text);
  await form
    .getByRole('button', {
      name: draft.kind === 'Text' ? 'Add note' : draft.kind === 'Range' ? 'Add range' : 'Add line',
      exact: true,
    })
    .click();
}

/** The note list's accessible grid. @throws Never. */
export function annotationList(studio: Studio) {
  return studio.getByRole('grid', { name: 'Annotations', exact: true });
}

/** The row whose accessible name starts with the note label. @throws Never. */
export function annotationRow(studio: Studio, label: string) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return annotationList(studio).getByRole('row', { name: new RegExp(`^${escaped}(?:,|$)`) });
}
