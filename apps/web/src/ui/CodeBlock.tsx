import { useEffect, useState } from 'react';
import { Button } from './Button';
import { highlight } from './highlight';

/**
 * CodeBlock: code in `type-code` inside a `line` frame, with a `panel` title bar
 * holding the title and a text action link or "Copy" button. Copy writes the exact code,
 * line breaks included, to the clipboard and the button reads "Copied" for a
 * moment.
 */

/** Props for {@link CodeBlock}. */
export interface CodeBlockProps {
  /** The title bar's text and the code region's accessible name, such as "Embed code". */
  title: string;
  /** The code, shown as is and wrapped at the frame's edge. */
  code: string;
  /** A registered syntax grammar; omitted or unknown languages remain plain. */
  language?: string;
  /** An external link replacing Copy in the title bar; opens in a new tab. */
  action?: { label: string; href: string };
}

type CopyState = 'idle' | 'copied' | 'failed';

const COPY_LABEL_BY_STATE: Record<CopyState, string> = {
  idle: 'Copy',
  copied: 'Copied',
  failed: 'Copy failed',
};

const COPY_RESULT_VISIBLE_MS = 2000;

/**
 * Copies text to the clipboard and tracks the result for the button label.
 * A rejected write is logged with its cause and shown as "failed"; it is not thrown.
 */
function useClipboardCopy(text: string) {
  const [state, setState] = useState<CopyState>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), COPY_RESULT_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch (cause) {
      console.error('Could not write the code to the clipboard.', cause);
      setState('failed');
    }
  }

  return { state, copy };
}

/** A titled, copyable code block. */
export function CodeBlock({ title, code, language, action }: CodeBlockProps) {
  const { state, copy } = useClipboardCopy(code);

  return (
    <div className="min-w-0 border border-line bg-canvas">
      <div className="flex h-8 items-center justify-between border-line border-b bg-panel px-3 text-ink-2">
        <span className="type-caption font-mono">{title}</span>
        {action ? (
          <Button variant="text" href={action.href} target="_blank" rel="noopener noreferrer">
            {action.label}
          </Button>
        ) : (
          <Button variant="text" onPress={copy}>
            {COPY_LABEL_BY_STATE[state]}
          </Button>
        )}
      </div>
      <section aria-label={title}>
        <pre className="type-code whitespace-pre-wrap break-words px-3 py-3 text-ink">
          {highlight(code, language)}
        </pre>
      </section>
    </div>
  );
}
