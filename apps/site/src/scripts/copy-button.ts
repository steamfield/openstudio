/**
 * The one copy behaviour on the site: `wireCopyButton` reveals a copy button and
 * copies through `@steamfield/ui/copy`, used by the prose code blocks in site.ts
 * and any landing copy control.
 */
import { copyText } from '@steamfield/ui/copy';

const FEEDBACK_MS = 2000;
const IDLE_LABEL = 'Copy';
const FAILED_MESSAGE = 'Copy failed. The code is selected; copy it with your keyboard.';

/** What a copy button copies and how it reports, for `wireCopyButton`. */
export type CopySource = {
  /** The text to copy, read at the moment of the click. May throw; the button then says Copy failed. */
  read: () => string;
  /** The polite live region that announces the outcome, if the button has one. */
  status?: Element | null;
  /** The announcement after a copy, read at the click, such as "Copied the React code." Defaults to "Copied." */
  copiedMessage?: () => string;
  /** Shows the text for a manual copy after a failure and returns what to announce. */
  onFailure?: () => string;
  /** Names the source in the console when `read` throws, such as 'Demo "maps/basic"'. */
  context: string;
};

/**
 * Reveals a copy button and copies `source.read()` through `@steamfield/ui/copy`
 * on each click. The button says Copied or Copy failed for two seconds, and the
 * status region, when given, announces the same. The region is cleared at each
 * press, so a repeated copy is announced again.
 */
export function wireCopyButton(button: HTMLButtonElement, source: CopySource): void {
  let restore: ReturnType<typeof setTimeout> | undefined;
  button.hidden = false;
  button.addEventListener('click', async () => {
    if (source.status) source.status.textContent = '';
    let copied = false;
    let message = 'Copied.';
    try {
      // Read before awaiting, so a tab chosen while the copy runs can't change what is announced.
      const text = source.read();
      message = source.copiedMessage?.() ?? message;
      copied = await copyText(text);
    } catch (error) {
      console.error(`${source.context} could not assemble its code to copy.`, error);
    }
    button.textContent = copied ? 'Copied' : 'Copy failed';
    if (source.status) {
      source.status.textContent = copied ? message : (source.onFailure?.() ?? FAILED_MESSAGE);
    }
    // A second press inside the window restarts it rather than being cut short.
    clearTimeout(restore);
    restore = setTimeout(() => {
      button.textContent = IDLE_LABEL;
      if (source.status) source.status.textContent = '';
    }, FEEDBACK_MS);
  });
}
