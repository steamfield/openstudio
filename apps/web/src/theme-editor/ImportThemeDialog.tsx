/** Coordinates the theme import choices and storage refusals. */
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import { served } from '@openstudio/library/location';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
} from '@openstudio/library/theme-errors';
import { useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { useChartStore } from '../app/StoreProvider';
import { useFolderSettings } from '../store/folder-settings';
import {
  chartsByTheme,
  importTheme,
  MAX_THEME_FILE_BYTES,
  planThemeImport,
  readThemeFile,
  type ThemeImportPlan,
} from '../themes/theme-library';
import { themeWords } from '../themes/theme-words';
import { Button, Dialog, Dropzone, Notice } from '../ui';
import { themeFailure } from './theme-failure';

/** Controls the theme import dialog and reports imported themes. */
export interface ImportThemeDialogProps {
  isOpen: boolean;
  onOpenChange(isOpen: boolean): void;
  /** After a theme was added, replaced or copied. */
  onImported(theme: StudioTheme): void;
}

/** Reads a theme file and offers a safe collision choice. */
export function ImportThemeDialog({ isOpen, onOpenChange, onImported }: ImportThemeDialogProps) {
  const { themes, store, location } = useChartStore();
  const [fileName, setFileName] = useState('');
  const [plan, setPlan] = useState<ThemeImportPlan | null>(null);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const selection = useRef(0);
  const folderTheme = useFolderSettings().theme;
  const isFolderTheme = plan !== null && plan.theme.id === folderTheme?.id;

  function close(open: boolean) {
    if (saving) return;
    finishClose(open);
  }
  function finishClose(open: boolean) {
    if (!open) {
      selection.current += 1;
      setBusy(false);
      setFileName('');
      setPlan(null);
      setError(null);
      setCount(null);
    }
    onOpenChange(open);
  }
  async function choose(file: File) {
    if (saving) return;
    const request = ++selection.current;
    setFileName(file.name);
    setPlan(null);
    setError(null);
    setBusy(true);
    try {
      if (file.size > MAX_THEME_FILE_BYTES)
        throw new ThemeFormatError('This file is too large to be a theme file.');
      const theme = await readThemeFile(new Uint8Array(await file.arrayBuffer()));
      const next = await planThemeImport(themes, theme);
      let chartCount: number | null = null;
      if (next.kind === 'collision') {
        try {
          chartCount = chartsByTheme(await store.list()).get(theme.id) ?? 0;
        } catch (cause) {
          console.error('Could not count charts using the theme.', cause);
        }
      }
      if (request !== selection.current) return;
      setCount(chartCount);
      setPlan(next);
    } catch (cause) {
      if (request !== selection.current) return;
      if (cause instanceof ThemeFormatError)
        setError({ title: 'This file cannot be imported', message: cause.message });
      else if (cause instanceof StoreUnavailableError) setError(storeFailure(cause));
      else {
        console.error('The theme file could not be read.', cause);
        setError({
          title: 'Could not import the theme',
          message: 'The theme could not be imported. Try again.',
        });
      }
    } finally {
      if (request === selection.current) setBusy(false);
    }
  }
  function storeFailure(cause: unknown) {
    return {
      title: 'Could not import the theme',
      message:
        location.kind === 'server'
          ? themeFailure(cause, location)
          : served(location)
            ? 'OpenStudio could not complete the request. Try again, or reload the page.'
            : 'Chart storage is not working. Reload the page and try again.',
    };
  }
  async function save(choice: 'add' | 'replace' | 'copy') {
    if (saving || !plan || plan.kind === 'same') return;
    setSaving(true);
    const request = selection.current;
    setBusy(true);
    setError(null);
    try {
      const result = await importTheme(themes, plan, choice);
      if (request !== selection.current) return;
      finishClose(false);
      onImported(result.theme);
    } catch (cause) {
      if (request !== selection.current) return;
      if (cause instanceof StaleThemeError) {
        try {
          const fresh = await planThemeImport(themes, plan.theme);
          if (request !== selection.current) return;
          setPlan(fresh);
          setError({
            title: 'The theme could not be imported',
            message: location.kind === 'server' ? themeFailure(cause, location) : cause.message,
          });
        } catch (replanCause) {
          if (request !== selection.current) return;
          setPlan(null);
          if (replanCause instanceof StoreUnavailableError) setError(storeFailure(replanCause));
          else {
            console.error('Could not refresh the theme import.', replanCause);
            setError({
              title: 'Could not import the theme',
              message: 'Choose the file again and try importing it.',
            });
          }
        }
      } else if (cause instanceof StoreUnavailableError) setError(storeFailure(cause));
      else if (cause instanceof StoreFullError)
        setError({
          title: 'The theme could not be imported',
          message: themeWords(location).full,
        });
      else if (
        cause instanceof ThemeFormatError ||
        cause instanceof ThemeAssetMissingError ||
        cause instanceof ThemeNotAllowedError
      )
        setError({
          title: 'The theme could not be imported',
          message: cause.message,
        });
      else {
        console.error('The theme could not be imported.', cause);
        setError({
          title: 'Could not import the theme',
          message: 'The theme could not be imported. Try again.',
        });
      }
    } finally {
      setSaving(false);
      if (request === selection.current) setBusy(false);
    }
  }
  return (
    <Dialog
      title="Import theme"
      isOpen={isOpen}
      onOpenChange={close}
      actions={
        <>
          <Button isDisabled={saving} onPress={() => close(false)}>
            Cancel
          </Button>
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
            <Button variant="text" isDisabled={saving}>
              Choose another file
            </Button>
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
        <Notice tone="danger" title={error.title}>
          {error.message}
        </Notice>
      )}
      {plan?.kind === 'same' && (
        <p>
          {isFolderTheme
            ? `“${plan.theme.name}” is already this folder's theme.`
            : themeWords(location).identical(plan.theme.name)}
        </p>
      )}
      {plan?.kind === 'collision' && (
        <>
          <p>
            {isFolderTheme
              ? `“${plan.theme.name}” has the same id as this folder's theme. Only the folder's file can replace it.`
              : themeWords(location).collision(plan.theme.name)}
          </p>
          {plan.canReplace && count !== null && (
            <p>
              {count === 0
                ? 'No charts use it.'
                : `Replace changes it for the ${count} ${count === 1 ? 'chart that uses' : 'charts that use'} it the next time they apply it.`}
            </p>
          )}
          <p>A copy is added beside it.</p>
        </>
      )}
    </Dialog>
  );
}
