/**
 * The upload dialog's file state: nothing chosen, reading, refused with its two lines, or read
 * into boundaries with each field's matches. The reading happens in the upload worker, one per
 * open dialog; only the latest choice's answer is kept. A file chosen while another is still being
 * read stops that worker and starts a new one, so the new file never waits for the old one's
 * parse. Closing the dialog stops the worker.
 */
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { StudioProject } from '@openstudio/core/project';
import type { UploadedBoundaries, UploadRefusalText } from '@openstudio/geography/uploaded';
import { useCallback, useEffect, useRef, useState } from 'react';
import { UNREADABLE } from './upload-copy';
import type { SetMatches, UploadReadRequest, UploadReadResult } from './upload-read';

/** Where the dialog is with its file. */
export type UploadFileState =
  | { kind: 'empty' }
  | { kind: 'reading'; fileName: string }
  | { kind: 'refused'; fileName: string; text: UploadRefusalText }
  | { kind: 'read'; boundaries: UploadedBoundaries; matches: SetMatches };

/** What {@link useUploadFile} returns. */
export interface UploadFile {
  state: UploadFileState;
  /** Reads `file`, replacing whatever was chosen before. */
  choose: (file: File) => void;
}

/** The worker's answer to request `id`. */
interface Answer {
  id: number;
  result: UploadReadResult;
}

/** The state a worker's answer leaves for `fileName`. */
function stateOf(result: UploadReadResult, fileName: string): UploadFileState {
  if (result.kind === 'read') return result;
  const text = result.kind === 'refused' ? result.text : { title: UNREADABLE, detail: '' };
  return { kind: 'refused', fileName, text };
}

/** The dialog's file, read in a worker when chosen or dropped, for the chart `project` of `type`. */
export function useUploadFile(project: StudioProject, type: UploadMapType): UploadFile {
  const [state, setState] = useState<UploadFileState>({ kind: 'empty' });
  const worker = useRef<Worker>(undefined);
  const latest = useRef({ id: 0, fileName: '', answered: true });
  useEffect(() => () => worker.current?.terminate(), []);
  const choose = useCallback(
    (file: File) => {
      if (!latest.current.answered) {
        worker.current?.terminate();
        worker.current = undefined;
      }
      const id = latest.current.id + 1;
      latest.current = { id, fileName: file.name, answered: false };
      setState({ kind: 'reading', fileName: file.name });
      if (!worker.current) {
        const reader = new Worker(new URL('./upload-reader.worker.ts', import.meta.url), {
          type: 'module',
        });
        reader.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
          if (data.id !== latest.current.id) return;
          latest.current.answered = true;
          setState(stateOf(data.result, latest.current.fileName));
        });
        // A worker that cannot start or throws outside a read: the fixed sentence, logged here.
        reader.addEventListener('error', (event) => {
          console.error('The boundary file reader stopped.', event.message);
          latest.current.answered = true;
          setState(stateOf({ kind: 'failed' }, latest.current.fileName));
        });
        worker.current = reader;
      }
      const request: UploadReadRequest & { id: number } = { id, file, project, type };
      worker.current.postMessage(request);
    },
    [project, type],
  );
  return { state, choose };
}
