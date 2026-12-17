/**
 * The dialog that creates, renames, resizes, copies and deletes a personal social size. It writes
 * the browser's size list itself, then tells the parent what was saved or deleted; it never
 * changes the chart.
 */

import { customSocialTarget, type SocialTarget } from '@openstudio/core/social-sizes';
import { useRef, useState } from 'react';
import { Dialog, Field, Notice, TextField } from '../ui';
import { DeleteActions, DraftNotes, FormActions, PixelField } from './SocialSizeDialogParts';
import {
  draftPixels,
  type SizeDraft,
  type SizeDraftErrors,
  sizeDraftErrors,
  socialRatio,
} from './social-size-draft';
import { presetConflict } from './state/social-preset-records';
import {
  addSocialPreset,
  removeSocialPreset,
  renameSocialPreset,
  SocialPresetConflictError,
  useSocialPresets,
} from './state/social-presets';

/** Props for {@link SocialSizeDialog}. */
export interface SocialSizeDialogProps {
  /**
   * `new`: the frame whose pixels seed the fields. `edit`: the personal size as it was when the
   * dialog opened. `copy`: a size this chart saved that the browser's list lacks.
   */
  target: SocialTarget;
  /** `new` creates a size, `edit` renames or resizes a personal one, `copy` saves the chart's. */
  mode: 'new' | 'edit' | 'copy';
  /** Called when the author cancels. */
  onClose: () => void;
  /** Called after the size is saved in this browser, with the size to select. */
  onSave: (target: SocialTarget) => void;
  /** Called after the size with this ID is deleted from this browser. */
  onDelete: (id: string) => void;
}

const TITLES = { new: 'New size', edit: 'Edit size', copy: 'Save size for other charts' };
const UNEXPECTED = 'The size could not be saved. Try again.';
const FIELDS = ['name', 'width', 'height'] as const;

function freshId(): string {
  return `custom:${crypto.randomUUID()}`;
}

/**
 * The size dialog, open as soon as it mounts. The parent renders it only while requested and
 * unmounts it after any callback.
 * @throws Never: refusals and storage trouble show inside the dialog.
 */
export function SocialSizeDialog({
  target,
  mode,
  onClose,
  onSave,
  onDelete,
}: SocialSizeDialogProps) {
  const { presets, warning } = useSocialPresets();
  const [draft, setDraft] = useState<SizeDraft>({
    name: mode === 'new' ? '' : target.name,
    width: String(target.width),
    height: String(target.height),
  });
  const [submitted, setSubmitted] = useState(false);
  const [nameRefusal, setNameRefusal] = useState<string>();
  const [refusal, setRefusal] = useState<string>();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Set when the author backs out of deleting, so focus returns to Delete size.
  const [keptAfterConfirm, setKeptAfterConfirm] = useState(false);
  const inputs = {
    name: useRef<HTMLInputElement>(null),
    width: useRef<HTMLInputElement>(null),
    height: useRef<HTMLInputElement>(null),
  };

  const width = draftPixels(draft.width);
  const height = draftPixels(draft.height);
  const pixelsChanged = mode !== 'new' && (width !== target.width || height !== target.height);
  const renames = mode === 'edit' && !pixelsChanged;
  const idInUse = !target.id.startsWith('custom:') || presets.some(({ id }) => id === target.id);
  const keepsId = mode === 'copy' && !pixelsChanged && !idInUse;
  const stale = mode === 'edit' ? presetConflict(presets, target) : undefined;
  const errors: SizeDraftErrors = submitted
    ? sizeDraftErrors(draft, presets, renames ? target.id : undefined)
    : {};
  const nameError = nameRefusal ?? errors.name;

  const edit = (field: keyof SizeDraft) => (value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    if (field === 'name') setNameRefusal(undefined);
    setRefusal(undefined);
  };

  const refuse = (cause: unknown) => {
    if (!(cause instanceof SocialPresetConflictError)) {
      console.error('Could not save a social size.', cause);
      setRefusal(UNEXPECTED);
    } else if (cause.field === 'name') {
      setNameRefusal(cause.message);
      inputs.name.current?.focus();
    } else setRefusal(cause.message);
  };

  const save = () => {
    setSubmitted(true);
    const found = sizeDraftErrors(draft, presets, renames ? target.id : undefined);
    const firstInvalid = FIELDS.find((field) => found[field]);
    if (firstInvalid) return inputs[firstInvalid].current?.focus();
    if (stale || width === undefined || height === undefined) return;
    try {
      if (renames) {
        renameSocialPreset(target, draft.name);
        onSave(customSocialTarget(target.id, draft.name, target.width, target.height));
        return;
      }
      const saved = customSocialTarget(keepsId ? target.id : freshId(), draft.name, width, height);
      addSocialPreset(saved);
      onSave(saved);
    } catch (cause) {
      refuse(cause);
    }
  };

  const remove = () => {
    try {
      removeSocialPreset(target);
      onDelete(target.id);
    } catch (cause) {
      setConfirmingDelete(false);
      refuse(cause);
    }
  };

  return (
    <Dialog
      title={TITLES[mode]}
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      actions={
        confirmingDelete ? (
          <DeleteActions
            onKeep={() => {
              setConfirmingDelete(false);
              setKeptAfterConfirm(true);
            }}
            onDelete={remove}
          />
        ) : (
          <FormActions
            canDelete={mode === 'edit'}
            focusDelete={keptAfterConfirm}
            isStale={Boolean(stale)}
            saveLabel={mode === 'edit' && pixelsChanged ? 'Save as new size' : 'Save size'}
            onDelete={() => setConfirmingDelete(true)}
            onCancel={onClose}
            onSave={save}
          />
        )
      }
    >
      {warning && <Notice tone="warning" title={warning} />}
      {(stale ?? refusal) && <Notice tone="danger" title={stale ?? refusal ?? ''} />}
      {confirmingDelete ? (
        <p>
          Delete “{target.name}” from this browser? Charts with adjustments for it keep their own
          copy.
        </p>
      ) : (
        <form
          aria-label={TITLES[mode]}
          className="grid gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            save();
          }}
        >
          <Field label="Name" error={nameError}>
            <TextField
              label="Name"
              inputRef={inputs.name}
              value={draft.name}
              onChange={edit('name')}
              placeholder="Weekend newsletter"
              autoFocus
            />
          </Field>
          <PixelField
            label="Width"
            inputRef={inputs.width}
            value={draft.width}
            error={errors.width}
            onChange={edit('width')}
          />
          <PixelField
            label="Height"
            inputRef={inputs.height}
            value={draft.height}
            error={errors.height}
            onChange={edit('height')}
          />
          <Field label="Ratio">
            <span className="type-data text-ink">
              {width && height ? socialRatio(width, height) : 'Enter both sides'}
            </span>
          </Field>
          <DraftNotes
            mode={mode}
            name={target.name}
            pixelsChanged={pixelsChanged}
            keepsId={keepsId}
          />
        </form>
      )}
    </Dialog>
  );
}
