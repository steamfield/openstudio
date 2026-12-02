/** Remembers, per browser, that the assistant has been connected once, so setup skips its introduction. */

const CONNECTED_BEFORE_KEY = 'openstudio.assistant.connectedBefore';

/** Whether this browser has connected the assistant before. Storage that can't be read counts as no. */
export function connectedBefore(): boolean {
  try {
    return localStorage.getItem(CONNECTED_BEFORE_KEY) === 'true';
  } catch {
    return false;
  }
}

/** Records a connection; a refused write only means the introduction shows again. */
export function markConnected(): void {
  try {
    localStorage.setItem(CONNECTED_BEFORE_KEY, 'true');
  } catch {
    // The introduction is the only thing that depends on this.
  }
}
