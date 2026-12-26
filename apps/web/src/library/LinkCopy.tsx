/** Lets someone take a chart link from a narrow window to a computer. */
import { useState } from 'react';
import { Button, Notice } from '../ui';

/** Copies the complete address, including the chart in its fragment. */
export function LinkCopy() {
  const [state, setState] = useState<'ready' | 'copied' | 'failed'>('ready');

  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      setState('copied');
    } catch (cause) {
      console.error('Could not copy the link.', cause);
      setState('failed');
    }
  }

  return (
    <div className="contents lg:hidden">
      {state === 'copied' ? (
        <output className="type-body">Copied.</output>
      ) : (
        <Button onPress={copy}>Copy link</Button>
      )}
      {state === 'failed' && (
        <div className="order-last basis-full">
          <Notice tone="danger" title="Could not copy the link">
            Copy the link from the address bar instead.
          </Notice>
        </div>
      )}
    </div>
  );
}
