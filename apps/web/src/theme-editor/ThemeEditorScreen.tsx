import { ThemeFormatError } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { requestLeave } from '../app/leave-guard';
import { themesHash } from '../app/routes';
import { useChartStore, useThemeStore } from '../app/StoreProvider';
import { downloadBlob } from '../shared/download';
import { StaleThemeError, ThemeNotFoundError } from '../store/theme-errors';
import type { ThemeMeta } from '../store/theme-types';
import { onThemeChange } from '../themes/theme-events';
import {
  chartsByTheme,
  defaultTheme,
  deleteTheme,
  duplicateTheme,
  exportThemeFile,
  listThemes,
  openTheme,
  saveTheme,
  setDefaultTheme,
  type ThemeAssetFont,
  type ThemeListing,
} from '../themes/theme-library';
import { Badge, Button, Checkbox, Dialog, Field, Menu, Notice, Segmented, TextField } from '../ui';
import { DeleteThemeDialog } from './DeleteThemeDialog';
import { ImportThemeDialog } from './ImportThemeDialog';
import { ColorsSection } from './sections/ColorsSection';
import { FontUpload, fontFamilyError } from './sections/FontUpload';
import { FooterSection } from './sections/FooterSection';
import { LayoutSection } from './sections/LayoutSection';
import { TypographySection } from './sections/TypographySection';
import { ThemeList } from './ThemeList';
import { ThemeSheet } from './ThemeSheet';
import { themeFailure } from './theme-failure';
import { useThemeDraft } from './useThemeDraft';

const EMPTY_FONTS: ThemeAssetFont[] = [];
export function ThemeEditorScreen({ id, back }: { id?: string; back?: string }) {
  const { themes: store, themesUnavailableReason } = useThemeStore();
  const { store: charts } = useChartStore();
  const draft = useThemeDraft();
  const { accept, dirtyRef } = draft;
  const acceptRef = useRef(accept);
  acceptRef.current = accept;
  const [listing, setListing] = useState<ThemeListing>({ themes: [], failed: false });
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(new Map());
  const [defaultId, setDefaultId] = useState<string | null>(null);
  const [meta, setMeta] = useState<ThemeMeta | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'unreadable' | 'failed'>(
    'loading',
  );
  const [message, setMessage] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState('light');
  const [deleting, setDeleting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [attested, setAttested] = useState(false);
  const [fonts, setFonts] = useState<ThemeAssetFont[]>(EMPTY_FONTS);
  const selected = useRef<string | null>(null);
  const loadSequence = useRef(0);
  const refresh = useCallback(async () => {
    const next = await listThemes(store);
    setListing(next);
    try {
      setDefaultId(await store.getDefaultId());
    } catch (cause) {
      console.error('Themes could not load their default.', cause);
      setMessage('Themes could not be loaded. Reload the page to try again.');
    }
  }, [store]);
  const load = useCallback(
    async (themeId: string) => {
      const sequence = ++loadSequence.current;
      setState('loading');
      try {
        const opened = await openTheme(store, themeId);
        if (sequence !== loadSequence.current) return;
        selected.current = themeId;
        if (opened.kind === 'built-in' || opened.kind === 'stored') {
          acceptRef.current(opened.theme);
          setMeta(opened.kind === 'stored' ? opened.meta : null);
          setState('ready');
        } else {
          acceptRef.current(null);
          setMeta(opened.kind === 'unreadable' ? opened.meta : null);
          setState(opened.kind);
        }
        setConflict(false);
      } catch (cause) {
        if (sequence !== loadSequence.current) return;
        console.error('Themes could not be loaded.', cause);
        setState('failed');
        setMessage('Themes could not be loaded. Reload the page to try again.');
      }
    },
    [store],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    let active = true;
    void charts.list().then(
      (records) => {
        if (active) setCounts(chartsByTheme(records));
      },
      (cause) => {
        console.error('Theme chart usage could not be loaded.', cause);
        if (active) setMessage('Chart usage could not be loaded. Reload the page to try again.');
      },
    );
    return () => {
      active = false;
    };
  }, [charts]);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const themeId = id ?? (await defaultTheme(store))?.id ?? 'clarity';
        if (active) await load(themeId);
      } catch (cause) {
        console.error('Themes could not be loaded.', cause);
        if (active) setMessage('Themes could not be loaded. Reload the page to try again.');
      }
    })();
    return () => {
      active = false;
      loadSequence.current++;
    };
  }, [id, store, load]);
  useEffect(
    () =>
      onThemeChange((event) => {
        void refresh();
        if (event.type === 'themeChanged' && event.id === selected.current && !dirtyRef.current)
          void load(event.id);
      }),
    [refresh, load, dirtyRef],
  );
  const draftFonts = draft.draft?.fonts;
  useEffect(() => {
    let active = true;
    if (!draftFonts?.length) {
      setFonts(EMPTY_FONTS);
      return;
    }
    void Promise.all(
      draftFonts.map(async (font) => {
        const asset = await store.getAsset(font.assetId);
        if (!asset) {
          console.warn(`The font “${font.family}” is no longer stored.`);
          return null;
        }
        return {
          family: font.family,
          weight: font.weight,
          style: font.style,
          bytes: new Uint8Array(await asset.arrayBuffer()),
        };
      }),
    ).then(
      (faces) => {
        if (active) setFonts(faces.filter((face) => face !== null));
      },
      (cause) => {
        console.error('The theme fonts could not be loaded.', cause);
        if (active) {
          setFonts(EMPTY_FONTS);
          setMessage('The theme fonts could not be loaded. Upload the fonts again.');
        }
      },
    );
    return () => {
      active = false;
    };
  }, [draftFonts, store]);
  function navigate(themeId?: string) {
    location.hash = themesHash(themeId, back);
  }
  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      await work();
    } catch (cause) {
      setMessage(themeFailure(cause));
      if (cause instanceof StaleThemeError) setConflict(true);
    } finally {
      setBusy(false);
    }
  }
  function useSaved(theme: StudioTheme, nextMeta: ThemeMeta) {
    draft.accept(theme);
    dirtyRef.current = false;
    setMeta(nextMeta);
    setConflict(false);
    setState('ready');
  }
  function copy(source: StudioTheme) {
    void action(async () => {
      const invalidFamily = source.fonts.map((font) => fontFamilyError(font.family)).find(Boolean);
      if (invalidFamily) throw new ThemeFormatError(invalidFamily);
      const copied = await duplicateTheme(store, source);
      useSaved(copied.theme, copied.meta);
      await refresh();
      navigate(copied.theme.id);
    });
  }
  function duplicate() {
    requestLeave(() => {
      if (draft.saved) copy(draft.saved);
    });
  }
  function save() {
    if (!draft.draft) return;
    const theme = draft.draft;
    void action(async () => {
      const saved = await saveTheme(store, theme, meta?.revision ?? null);
      useSaved(theme, saved);
      await refresh();
    });
  }
  async function remove() {
    if (!meta) return;
    const deletingMeta = meta;
    setBusy(true);
    setMessage(undefined);
    try {
      await deleteTheme(store, deletingMeta.id, deletingMeta.revision);
    } catch (cause) {
      setMessage(themeFailure(cause));
      setDeleting(false);
      if (cause instanceof StaleThemeError) {
        setConflict(true);
        return;
      }
      if (!(cause instanceof ThemeNotFoundError)) return;
    } finally {
      setBusy(false);
    }
    setDeleting(false);
    draft.accept(null);
    dirtyRef.current = false;
    await refresh();
    navigate('clarity');
  }
  const theme = draft.draft;
  const readonly = !meta || !meta.editable;
  const defaultName =
    listing.themes.find((item) => item.id === defaultId && item.selectable)?.name ?? 'Clarity';
  return (
    <div className="flex h-full min-w-desk flex-col">
      <header className="flex h-topbar shrink-0 items-center gap-4 border-b border-line-strong px-4">
        <a
          href="#/"
          className="type-body-large inline-flex min-h-control items-center gap-2 tracking-brand text-ink no-underline hover:text-ink-2 focus-visible:focus-ring"
        >
          <svg viewBox="0 0 18 18" aria-hidden="true" className="size-icon">
            <rect
              x="0.5"
              y="0.5"
              width="17"
              height="17"
              fill="none"
              stroke="currentColor"
              strokeDasharray="2 2"
            />
          </svg>
          <span className="font-bold">OpenStudio</span>
        </a>
        {theme && (
          <Menu
            label={theme.name}
            trigger={
              <Button variant="ghost" aria-label={`${theme.name}, theme menu`}>
                {theme.name}
              </Button>
            }
            sections={[
              {
                id: 'theme',
                items: [
                  {
                    id: 'export',
                    label: 'Export theme',
                    onAction: () => {
                      void action(async () => {
                        const file = await exportThemeFile(store, theme);
                        downloadBlob(
                          new Blob([new Uint8Array(file.bytes)], { type: 'application/json' }),
                          file.name,
                        );
                      });
                    },
                  },
                  ...(meta
                    ? [
                        {
                          id: 'delete',
                          label: 'Delete theme…',
                          isDanger: true,
                          onAction: () => setDeleting(true),
                        },
                      ]
                    : []),
                ],
              },
            ]}
          />
        )}
        <output>{draft.dirty && <Badge tone="warning">Unsaved changes</Badge>}</output>
        <div className="ml-auto">
          <Button
            variant="ghost"
            onPress={() => {
              location.hash = back ?? '#/';
            }}
          >
            {back ? 'Back to the chart' : 'Back to your charts'}
          </Button>
        </div>
      </header>
      {(themesUnavailableReason || listing.failed || message) && (
        <section aria-label="Theme notices">
          {themesUnavailableReason && (
            <div className="px-4">
              <Notice
                isLive={false}
                title="This browser is not keeping themes. Export themes to save them."
              />
            </div>
          )}
          {(listing.failed || message) && (
            <div className="px-4">
              <Notice
                title={message ?? 'Themes could not be loaded. Reload the page to try again.'}
                tone="warning"
                actions={
                  conflict && theme ? (
                    <>
                      <Button
                        onPress={() => {
                          setMessage(undefined);
                          void load(theme.id);
                        }}
                      >
                        Reload theme
                      </Button>
                      <Button onPress={() => copy(theme)}>Save as a copy</Button>
                    </>
                  ) : undefined
                }
              />
            </div>
          )}
        </section>
      )}
      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Theme library"
          className="flex min-h-0 w-52 shrink-0 flex-col gap-3 overflow-auto border-r border-line-strong p-3"
        >
          <h1 className="type-heading">Themes</h1>
          <ThemeList
            items={listing.themes}
            selected={selected.current}
            counts={counts}
            onSelect={navigate}
          />
          <Button onPress={duplicate} isDisabled={!theme || busy}>
            Duplicate
          </Button>
          <Button variant="text" onPress={() => setImporting(true)}>
            Import
          </Button>
        </aside>
        <main className="min-h-0 min-w-0 flex-1 overflow-auto bg-panel">
          <div className="flex items-center gap-3 border-b border-line px-4 py-3">
            <span className="type-label">Preview</span>
            <Segmented
              label="Preview"
              value={dark}
              onChange={setDark}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
            <span className="type-caption ml-auto text-muted">Drawn with your unsaved changes</span>
          </div>
          <div className="p-6">
            {state === 'ready' && theme ? (
              <ThemeSheet theme={theme} dark={dark === 'dark'} fonts={fonts} />
            ) : state === 'loading' ? (
              <p>Opening theme</p>
            ) : state === 'missing' ? (
              <Notice
                title="This theme is not in this browser."
                actions={<Button onPress={() => navigate()}>Open themes</Button>}
              />
            ) : state === 'unreadable' ? (
              <Notice
                title="This theme cannot be read."
                actions={<Button onPress={() => setDeleting(true)}>Delete theme</Button>}
              />
            ) : null}
          </div>
        </main>
        <aside
          aria-label="Theme settings"
          className="flex min-h-0 w-inspector shrink-0 flex-col border-l border-line-strong"
        >
          {theme && state === 'ready' && (
            <>
              <div className="min-h-0 flex-1 overflow-auto">
                <div className="grid gap-2 p-3">
                  {readonly && (
                    <Notice
                      isLive={false}
                      title={`${theme.name} is built in and opens read-only.`}
                      actions={
                        <Button variant="primary" onPress={duplicate} isDisabled={busy}>
                          Duplicate to edit
                        </Button>
                      }
                    />
                  )}
                  <Field label="Name" layout="stack">
                    <TextField
                      label="Name"
                      value={theme.name}
                      isDisabled={readonly || busy}
                      onChange={(name) => draft.setDraft({ ...theme, name })}
                    />
                  </Field>
                  <Checkbox
                    label="Use for new charts"
                    value={defaultId === theme.id}
                    isDisabled={busy}
                    onChange={(value) => {
                      void action(async () => {
                        await setDefaultTheme(store, value ? theme.id : null);
                        await refresh();
                      });
                    }}
                  />
                  <p className="type-caption text-muted">
                    New charts start with {defaultName} now. Charts you already made keep their
                    theme.
                  </p>
                </div>
                <TypographySection
                  theme={theme}
                  disabled={readonly || busy}
                  onChange={draft.setDraft}
                >
                  <FontUpload
                    theme={theme}
                    disabled={readonly || busy}
                    onChange={draft.setDraft}
                    store={store}
                    attested={attested}
                    onAttestedChange={setAttested}
                    uploadEpoch={draft.uploadEpoch}
                  />
                </TypographySection>
                <ColorsSection
                  theme={theme}
                  disabled={readonly || busy}
                  onChange={draft.setDraft}
                />
                <FooterSection
                  theme={theme}
                  disabled={readonly || busy}
                  onChange={draft.setDraft}
                />
                <LayoutSection
                  theme={theme}
                  disabled={readonly || busy}
                  onChange={draft.setDraft}
                />
              </div>
              {!readonly && (
                <footer className="grid shrink-0 gap-2 border-t border-line p-3">
                  <p className="type-caption text-muted">
                    After you save, charts using {theme.name} show “Theme updated” in Layout.
                    Nothing changes until their author applies it.
                  </p>
                  <div className="flex justify-between gap-2">
                    <Button onPress={draft.discard} isDisabled={!draft.dirty || busy}>
                      Discard changes
                    </Button>
                    <Button
                      variant="primary"
                      onPress={save}
                      isDisabled={
                        !draft.dirty ||
                        busy ||
                        theme.fonts.some((font) => fontFamilyError(font.family))
                      }
                    >
                      Save theme
                    </Button>
                  </div>
                </footer>
              )}
            </>
          )}
        </aside>
      </div>
      <Dialog
        title={`Discard changes to “${theme?.name ?? ''}”?`}
        isOpen={Boolean(draft.pending)}
        onOpenChange={(open) => {
          if (!open) draft.cancelLeave();
        }}
        actions={
          <>
            <Button onPress={draft.cancelLeave}>Keep editing</Button>
            <Button variant="primary" onPress={draft.confirmLeave}>
              Discard changes
            </Button>
          </>
        }
      >
        Your edits since the last save are lost. The saved theme stays as it was.
      </Dialog>
      <DeleteThemeDialog
        name={theme?.name ?? meta?.name ?? ''}
        count={counts.get(meta?.id ?? '') ?? 0}
        isOpen={deleting}
        busy={busy}
        onOpenChange={setDeleting}
        onDelete={() => {
          void remove();
        }}
      />
      {importing && (
        <ImportThemeDialog
          isOpen={importing}
          onOpenChange={setImporting}
          onImported={(imported) => {
            setImporting(false);
            requestLeave(() => navigate(imported.id));
            void refresh();
          }}
        />
      )}
    </div>
  );
}
