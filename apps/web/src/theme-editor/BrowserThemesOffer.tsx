/** Offers a one-time copy from browser themes to the active server. */
import type { ThemeStore } from '@openstudio/library/theme-types';
import { useEffect, useState } from 'react';
import { useChartStore, useThemeStore } from '../app/StoreProvider';
import {
  browserThemesToCopy,
  copyBrowserThemes,
  settleThemeCopy,
  themeCopySettled,
} from '../themes/browser-theme-copy';
import { themeWords } from '../themes/theme-words';
import { Button, Notice } from '../ui';
import { themeFailure } from './theme-failure';

type CopyResult = Awaited<ReturnType<typeof copyBrowserThemes>>;

/** Shows the offer, waits for all restore results, then keeps the host's choice.
 * @throws Error when rendered without a store provider.
 */
export function BrowserThemesOffer({ onCopied }: { onCopied(): Promise<void> }) {
  const { location } = useChartStore();
  const { themes } = useThemeStore();
  const host = location.kind === 'server' ? location.host : null;
  const [source, setSource] = useState<{ store: ThemeStore; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(host !== null);
  const [result, setResult] = useState<CopyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!host || themeCopySettled(host)) {
      setChecking(false);
      return;
    }
    setChecking(true);
    void browserThemesToCopy(themes).then(
      (next) => {
        if (active) {
          if (next?.count === 0) settleThemeCopy(host);
          setSource(next?.count ? next : null);
          setChecking(false);
        }
      },
      (cause) => {
        console.warn('This browser could not read themes to copy.', cause);
        if (active) setChecking(false);
      },
    );
    return () => {
      active = false;
    };
  }, [host, themes]);

  async function copy() {
    if (!source || !host || busy) return;
    setBusy(true);
    try {
      const next = await copyBrowserThemes(source.store, themes);
      if (
        next.imported.length + next.copied.length + next.identical.length > 0 ||
        !next.failed.length
      )
        settleThemeCopy(host);
      setSource(null);
      setResult(next);
      await onCopied();
    } catch (cause) {
      setError(themeFailure(cause, location));
    } finally {
      setBusy(false);
    }
  }
  if (!host) return null;
  return (
    <section aria-label="Browser theme copy" aria-busy={checking || busy} className="px-4">
      {source && (
        <Notice
          title={`Copy this browser's themes to ${host}?`}
          actions={
            <>
              <Button isDisabled={busy} onPress={() => void copy()}>
                Copy themes
              </Button>
              <Button
                isDisabled={busy}
                onPress={() => {
                  settleThemeCopy(host);
                  setSource(null);
                }}
              >
                Don't copy
              </Button>
            </>
          }
        >
          This browser has {source.count} {source.count === 1 ? 'theme that is' : 'themes that are'}{' '}
          not on the server. Copying shares them with everyone who signs in to {host}.
        </Notice>
      )}
      {result && (
        <Notice
          tone={result.failed.length ? 'warning' : 'info'}
          title={`Copied ${result.imported.length} ${result.imported.length === 1 ? 'theme' : 'themes'} to ${host}.`}
        >
          {result.copied.map(({ from, to }) => (
            <p key={from}>
              “{from}” was imported as “{to}”.
            </p>
          ))}
          {result.identical.map((name) => (
            <p key={name}>{themeWords(location).identical(name)}</p>
          ))}
          {result.failed.map(({ name, reason }) => (
            <p key={name}>{reason}</p>
          ))}
        </Notice>
      )}
      {error && <Notice tone="danger" title={error} />}
    </section>
  );
}
