/**
 * The upload dialog's worker: reads each file it is sent with `readUpload` off the main thread and
 * posts back what that came to with the request's id. An unexpected failure is logged here, with
 * its cause, and posted as `failed` so the dialog shows its fixed sentence.
 */
import { readUpload, type UploadReadRequest, type UploadReadResult } from './upload-read';

addEventListener('message', (event: MessageEvent<UploadReadRequest & { id: number }>) => {
  const { id, ...request } = event.data;
  void readUpload(request)
    .catch((cause: unknown): UploadReadResult => {
      console.error('Reading a boundary file failed unexpectedly.', cause);
      return { kind: 'failed' };
    })
    .then((result) => postMessage({ id, result }));
});
