/**
 * The upload dialog, opened from the geography picker's "Upload boundaries" row: choose or drop a
 * GeoJSON or TopoJSON file, see its shapes and pick the field that names each region, then use
 * the boundaries through `map.uploadGeography` as one undo step. Laid out by the `MapUpload`
 * board. A file that cannot be used shows why and what to change, announced, and the dialog stays
 * open for another; Back returns to the picker as it was left.
 */

import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import type { UploadedBoundaries } from '@openstudio/geography/uploaded';
import { type JSX, useState } from 'react';
import { runOperationWithBoundaries } from '../../../editor/commands/run-operation';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Dialog, DialogPresence, Dropzone, Notice } from '../../../ui';
import { BOUNDARY_FILE_TYPES, UploadedFileBody } from './UploadedFileBody';
import { DROP_HINT, fileSummary, INTRO, READING } from './upload-copy';
import { useUploadChoice } from './use-upload-choice';
import { type UploadFileState, useUploadFile } from './use-upload-file';

/** Props for {@link UploadBoundaries}. */
export interface UploadBoundariesProps {
  /** Whether the dialog is open. */
  isOpen: boolean;
  /** The chart the boundaries are for: its place column counts each field's matches. */
  project: StudioProject;
  /** The map type to make when the chart is not a map yet, from the tile that opened the picker. */
  type: UploadMapType;
  /** Back: closes this dialog and reopens the geography picker. */
  onBack: () => void;
  /** Called when the author closes the dialog with Escape or Cancel, or after the upload applies. */
  onClose: () => void;
}

/** The dialog's title, which is also its accessible name. */
const TITLE = 'Upload boundaries';

/** The call that puts `boundaries` on the map, matching regions by `field` of set `objectKey`. */
function uploadCall(
  type: UploadMapType,
  boundaries: UploadedBoundaries,
  objectKey: string | undefined,
  field: string,
): OperationCall {
  return {
    name: 'map.uploadGeography',
    input: {
      type,
      name: boundaries.name,
      features: boundaries.features,
      idField: field,
      ...(objectKey === undefined ? {} : { objectKey }),
    },
  };
}

/**
 * What the dialog's status says: the file being read, or what a read file holds, which stays said
 * while the file is shown. A refusal is announced by its own alert.
 */
function readingStatus(state: UploadFileState): string {
  if (state.kind === 'reading') return `${READING} ${state.fileName}`;
  if (state.kind === 'read')
    return `${state.boundaries.fileName}: ${fileSummary(state.boundaries)}.`;
  return '';
}

/** The upload dialog, named "Upload boundaries". */
export function UploadBoundaries(props: UploadBoundariesProps): JSX.Element | null {
  return <DialogPresence>{props.isOpen && <OpenUploadBoundaries {...props} />}</DialogPresence>;
}

/** The open dialog; its file and choices last until it closes. */
function OpenUploadBoundaries({ project, type, onBack, onClose }: UploadBoundariesProps) {
  const { commandDeps } = useEditor();
  const file = useUploadFile(project, type);
  const { state } = file;
  const read = state.kind === 'read' ? state : undefined;
  const boundaries = read?.boundaries;
  const choice = useUploadChoice(boundaries, read?.matches);
  const [refusal, setRefusal] = useState<string>();
  const [pending, setPending] = useState(false);
  const choose = (chosen: File) => {
    setRefusal(undefined);
    file.choose(chosen);
  };
  const field = choice.field;
  const canUse = boundaries !== undefined && field !== undefined && !pending;

  async function use() {
    if (!boundaries || field === undefined) return;
    setPending(true);
    const call = uploadCall(type, boundaries, choice.chosenSet?.set.objectKey, field);
    const outcome = await runOperationWithBoundaries(commandDeps, call);
    setPending(false);
    if (outcome.status === 'applied') onClose();
    else if (outcome.status === 'refused' || outcome.status === 'not-loaded')
      setRefusal(outcome.message);
  }

  // A refusal already says what to do, so only the empty dialog explains its disabled button.
  const hint = state.kind === 'empty' ? 'Choose a file first.' : undefined;
  return (
    <Dialog
      title={TITLE}
      isOpen
      onOpenChange={(open) => !open && onClose()}
      actions={
        <>
          <Button onPress={onBack}>Back</Button>
          {hint && <p className="type-caption mr-auto self-center text-muted">{hint}</p>}
          <Button onPress={onClose}>Cancel</Button>
          <Button variant="primary" isDisabled={!canUse} onPress={use}>
            {pending ? 'Using these boundaries' : 'Use these boundaries'}
          </Button>
        </>
      }
    >
      <p>{INTRO}</p>
      {state.kind === 'refused' && (
        <Notice tone="danger" title={state.text.title}>
          {state.text.detail || undefined}
        </Notice>
      )}
      <output className={boundaries ? 'sr-only' : 'type-body block text-muted'}>
        {readingStatus(state)}
      </output>
      {boundaries ? (
        <UploadedFileBody boundaries={boundaries} choice={choice} onFile={choose} />
      ) : (
        <Dropzone
          title="Drop a boundary file"
          dropTitle="Drop the file to upload it"
          chooseLabel={state.kind === 'refused' ? 'Choose another file' : 'Choose a file'}
          accept={BOUNDARY_FILE_TYPES}
          onFile={choose}
        >
          {DROP_HINT}
        </Dropzone>
      )}
      {refusal && <Notice tone="danger" title={refusal} />}
    </Dialog>
  );
}
