import { ThemeFormatError } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { StoreFullError } from '@openstudio/library/errors';
import { useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { useChartStore } from '../app/StoreProvider';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
} from '../store/theme-errors';
import {
  chartsByTheme,
  importTheme,
  planThemeImport,
  readThemeFile,
  type ThemeImportPlan,
} from '../themes/theme-library';
import { Button, Dialog, Dropzone, Notice } from '../ui';

export interface ImportThemeDialogProps {
  isOpen: boolean;
  onOpenChange(isOpen: boolean): void;
  /** After a theme was added, replaced or copied. */
  onImported(theme: StudioTheme): void;
}

export function ImportThemeDialog({ isOpen, onOpenChange, onImported }: ImportThemeDialogProps) {
  const { themes, store } = useChartStore();
  const [fileName, setFileName] = useState('');
  const [plan, setPlan] = useState<ThemeImportPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const selection = useRef(0);

  function close(open: boolean) {
    if (!open) {
      selection.current += 1;
      setBusy(false);
      setFileName('');
      setPlan(null);
      setError(null);
      setCount(0);
    }
    onOpenChange(open);
  }
  async function choose(file: File) {
    const request = ++selection.current;
    setFileName(file.name);
    setPlan(null);
    setError(null);
    setBusy(true);
    try {
      const theme = await readThemeFile(new Uint8Array(await file.arrayBuffer()));
      const next = await planThemeImport(themes, theme);
      const charts = next.kind === 'collision' ? await store.list() : [];
      if (request !== selection.current) return;
      setCount(chartsByTheme(charts).get(theme.id) ?? 0);
      setPlan(next);
    } catch (cause) {
      if (request !== selection.current) return;
      if (cause instanceof ThemeFormatError) setError(cause.message);
      else {
        console.error('The theme file could not be read.', cause);
        setError('The theme file could not be read. Try again.');
      }
    } finally {
      if (request === selection.current) setBusy(false);
    }
  }
  async function save(choice: 'add' | 'replace' | 'copy') {
    if (!plan || plan.kind === 'same') return;
    setBusy(true);
    setError(null);
    try {
      const result = await importTheme(themes, plan, choice);
      close(false);
      onImported(result.theme);
    } catch (cause) {
      if (cause instanceof StoreFullError)
        setError('The theme was not saved. This browser is out of space; delete charts or themes.');
      else if (
        cause instanceof ThemeFormatError ||
        cause instanceof ThemeAssetMissingError ||
        cause instanceof ThemeNotAllowedError ||
        cause instanceof StaleThemeError
      )
        setError(cause.message);
      else {
        console.error('The theme could not be imported.', cause);
        setError('The theme could not be imported. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Import theme"
      isOpen={isOpen}
      onOpenChange={close}
      actions={
        <>
          <Button onPress={() => close(false)}>Cancel</Button>
          {plan?.kind === 'collision' ? (
            <>
              {plan.canReplace && (
                <Button isDisabled={busy} onPress={() => void save('replace')}>
                  Replace
                </Button>
              )}
              <Button variant="primary" isDisabled={busy} onPress={() => void save('copy')}>
                Import as a copy
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              isDisabled={busy || plan?.kind !== 'add'}
              onPress={() => void save('add')}
            >
              Import theme
            </Button>
          )}
        </>
      }
    >
      <p>Choose a theme file exported from OpenStudio. Its fonts come with it.</p>
      {fileName ? (
        <div className="flex items-center gap-2 border-y border-line py-2">
          <span className="type-data min-w-0 flex-1 truncate">{fileName}</span>
          <FileTrigger
            acceptedFileTypes={['.json']}
            onSelect={(files) => {
              const file = files?.item(0);
              if (file) void choose(file);
            }}
          >
            <Button variant="text">Choose another file</Button>
          </FileTrigger>
        </div>
      ) : (
        <Dropzone
          title="Choose a theme file"
          accept={['.json']}
          onFile={(file) => void choose(file)}
        />
      )}
      {error && (
        <Notice
          tone="danger"
          title={plan ? 'The theme could not be imported' : 'This file cannot be imported'}
        >
          {error}
        </Notice>
      )}
      {plan?.kind === 'same' && <p>“{plan.theme.name}” is already in this browser.</p>}
      {plan?.kind === 'collision' && (
        <>
          <p>“{plan.theme.name}” is already in this browser with different settings.</p>
          {plan.canReplace && (
            <p>
              Replace changes it for the {count}{' '}
              {count === 1 ? 'chart that uses' : 'charts that use'} it the next time they apply it.
            </p>
          )}
          <p>A copy is added beside it.</p>
        </>
      )}
    </Dialog>
  );
}
