import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RecoveryScreen } from './RecoveryScreen';

/** RecoveryBoundary's fallback, rendered to markup outside the editor's provider. */

/** The visible text inside each `tag` element of `markup`, in order. */
function textsOf(markup: string, tag: string): string[] {
  const pattern = new RegExp(`<${tag}\\b[^>]*>(.*?)</${tag}>`, 'gs');
  return [...markup.matchAll(pattern)].map(([, inner]) => inner.replace(/<[^>]+>/g, '').trim());
}

function render(message: string): string {
  return renderToStaticMarkup(
    createElement(RecoveryScreen, {
      message,
      location: { kind: 'browser' },
      onDownloadDraft() {},
      onRestart() {},
    }),
  );
}

describe('recovery screen', () => {
  it('shows its heading, the download and restart buttons, and why a download failed', () => {
    const markup = render('The saved draft could not be downloaded.');
    expect(textsOf(markup, 'main')).toHaveLength(1);
    expect(textsOf(markup, 'h1')).toEqual(['The editor could not display this document']);
    expect(textsOf(markup, 'button')).toEqual(['Download saved chart', 'Restart with an example']);
    expect(textsOf(markup, 'output')).toEqual(['The saved draft could not be downloaded.']);
  });

  it('keeps an empty output mounted before any download fails', () => {
    expect(textsOf(render(''), 'output')).toEqual(['']);
  });
});
