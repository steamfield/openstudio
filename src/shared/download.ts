/** Hands a Blob to the browser as a downloaded file. */

/** How long a download's object URL lives before it is revoked. */
const OBJECT_URL_LIFETIME_MS = 1000;

/** Starts a browser download of `blob` as `name` through a temporary object URL. */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
  }
}
