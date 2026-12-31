/** Edits themes and manages the library default through the active theme store. */
import { themeIsCurrent } from '@openstudio/core/theme/chart-theme';
import { parseTheme, ThemeFormatError } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { StaleThemeError, ThemeNotFoundError } from '@openstudio/library/theme-errors';
import type { ThemeMeta } from '@openstudio/library/theme-types';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { requestLeave } from '../app/leave-guard';
import { themesHash } from '../app/routes';
import { useChartStore, useThemeStore } from '../app/StoreProvider';
import { onLibraryChange } from '../charts/library-events';
import { Brand } from '../shared/Brand';
import { downloadBlob } from '../shared/download';
import { useFolderSettings } from '../store/folder-settings';
import { FOLDER_OWNS_THEME, FOLDER_SETS_DEFAULT } from '../store/folder-theme-store';
import {
  type ApplyAllProgress,
  type ApplyAllResult,
  applyThemeToAll,
  CHARTS_LOAD_FAILURE,
  onThemeChartsChanged,
  readThemeChart,
  type ThemeChartTarget,
  themeCharts,
} from '../themes/apply-all';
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
import { themeWords } from '../themes/theme-words';
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogPresence,
  Field,
  Icon,
  Loading,
  Menu,
  Notice,
  Segmented,
  TextField,
  useLoadingTransition,
} from '../ui';
import { ApplyAllDialog } from './ApplyAllDialog';
import { BrowserThemesOffer } from './BrowserThemesOffer';
import { DeleteThemeDialog } from './DeleteThemeDialog';
import { ImportThemeDialog } from './ImportThemeDialog';
import { BrandSection } from './sections/BrandSection';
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
/** Displays the theme library, draft and preview. */
export function ThemeEditorScreen({ id, back }: { id?: string; back?: string }) {
  const { themes: store, themesUnavailableReason } = useThemeStore();
  const { store: charts, location: chartLocation } = useChartStore();
  const words = themeWords(chartLocation);
  const folderSetsDefault = useFolderSettings().theme !== null;
  const [uploadingFonts, setUploadingFonts] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const uploading = uploadingFonts || uploadingLogo;
  const draft = useThemeDraft(uploading);
  const { accept, dirtyRef } = draft;
  const acceptRef = useRef(accept);
  acceptRef.current = accept;
  const [listing, setListing] = useState<ThemeListing>({ themes: [], failed: false });
  const [countsReady, setCountsReady] = useState(false);
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(new Map());
  const [defaultId, setDefaultId] = useState<string | null>(null);
  const [meta, setMeta] = useState<ThemeMeta | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'unreadable' | 'failed'>(
    'loading',
  );
  const [message, setMessage] = useState<string>();
  const [conflict, setConflict] = useState<'changed' | 'deleted' | null>(null);
  const opening = useLoadingTransition(state === 'loading');
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState('light');
  const [deleting, setDeleting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [applyTarget, setApplyTarget] = useState<{
    theme: StudioTheme;
    revision: number | null;
    targets: ThemeChartTarget[];
  } | null>(null);
  const [applyProgress, setApplyProgress] = useState<ApplyAllProgress | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyAllResult | null>(null);
  const [updates, setUpdates] = useState<{
    theme: StudioTheme;
    charts: (ThemeChartTarget & { current: boolean })[];
  } | null>(null);
  const targets = useMemo(
    () => (updates?.theme === draft.saved ? updates.charts.filter((chart) => !chart.current) : []),
    [updates, draft.saved],
  );
  const applyController = useRef<AbortController | null>(null);
  const resultsRegion = useRef<HTMLElement>(null);
  useEffect(() => () => applyController.current?.abort(), []);
  useEffect(() => {
    if (applyResult && !applyTarget) resultsRegion.current?.focus();
  }, [applyResult, applyTarget]);
  const [attested, setAttested] = useState(false);
  const [loadedFonts, setLoadedFonts] = useState<{ key: string; fonts: ThemeAssetFont[] }>({
    key: '[]',
    fonts: EMPTY_FONTS,
  });
  const assetCache = useRef(new Map<string, Promise<Uint8Array | null>>());
  const [selected, setSelected] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const routeNotice = useRef<string | undefined>(undefined);
  const focusAfterLoad = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLFieldSetElement>(null);
  const loadSequence = useRef(0);
  const refresh = useCallback(async () => {
    const next = await listThemes(store);
    setListing(next);
    try {
      setDefaultId(await store.getDefaultId());
    } catch (cause) {
      console.error('Themes could not load their default.', cause);
      setMessage(
        chartLocation.kind === 'server'
          ? themeFailure(cause, chartLocation)
          : 'Themes could not be loaded. Reload the page to try again.',
      );
    }
  }, [store, chartLocation]);
  const load = useCallback(
    /** keepEdits: an automatic reload of the open theme leaves edits made while it read. */
    async (themeId: string, { keepEdits = false } = {}) => {
      const sequence = ++loadSequence.current;
      const changing = selectedRef.current !== themeId;
      if (changing) {
        applyController.current?.abort();
        setState('loading');
        setApplyResult(null);
        setApplyTarget(null);
        setApplyProgress(null);
        setMessage(routeNotice.current);
        routeNotice.current = undefined;
        selectedRef.current = themeId;
        setSelected(themeId);
      }
      try {
        const opened = await openTheme(store, themeId);
        if (sequence !== loadSequence.current) return;
        // Save's revision check still catches a newer stored copy.
        if (keepEdits && !changing && dirtyRef.current) return;
        if (opened.kind === 'built-in' || opened.kind === 'stored') {
          acceptRef.current(opened.theme);
          setMeta(opened.kind === 'stored' ? opened.meta : null);
          setState('ready');
        } else {
          acceptRef.current(null);
          setMeta(opened.kind === 'unreadable' ? opened.meta : null);
          setState(opened.kind);
        }
        setConflict(null);
      } catch (cause) {
        if (sequence !== loadSequence.current) return;
        console.error('Themes could not be loaded.', cause);
        if (changing) setState('failed');
        setMessage(
          chartLocation.kind === 'server'
            ? themeFailure(cause, chartLocation)
            : 'Themes could not be loaded. Reload the page to try again.',
        );
      }
    },
    [store, dirtyRef, chartLocation],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    const saved = draft.saved;
    if (!saved) return;
    const fail = (cause: unknown) => {
      console.error('Charts needing a theme update could not be loaded.', cause);
      if (active) setMessage(CHARTS_LOAD_FAILURE);
    };
    void themeCharts(saved.id, charts).then((initial) => {
      if (!active) return;
      setUpdates({
        theme: saved,
        charts: initial.map((chart) => ({
          ...chart,
          current: themeIsCurrent(chart.project, saved),
        })),
      });
      const sequence = new Map<string, number>();
      unsubscribe = onThemeChartsChanged(
        saved.id,
        charts,
        initial.map(({ id }) => id),
        (id, meta) => {
          const request = (sequence.get(id) ?? 0) + 1;
          sequence.set(id, request);
          void readThemeChart(saved.id, meta, charts).then((chart) => {
            if (!active || sequence.get(id) !== request) return;
            setUpdates((previous) => {
              if (previous?.theme !== saved) return previous;
              const next = previous.charts.filter((item) => item.id !== id);
              if (chart) next.push({ ...chart, current: themeIsCurrent(chart.project, saved) });
              next.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
              return { theme: saved, charts: next };
            });
          }, fail);
        },
        fail,
      );
    }, fail);
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [charts, draft.saved]);
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const refreshCounts = () => {
      const request = ++sequence;
      void charts.list().then(
        (records) => {
          if (active && request === sequence) {
            setCounts(chartsByTheme(records));
            setCountsReady(true);
          }
        },
        (cause) => {
          console.error('Theme chart usage could not be loaded.', cause);
          if (active && request === sequence) setMessage(CHARTS_LOAD_FAILURE);
        },
      );
    };
    const unsubscribe = onLibraryChange(refreshCounts);
    refreshCounts();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [charts]);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const themeId = id ?? (await defaultTheme(store))?.id ?? 'clarity';
        if (active) await load(themeId, { keepEdits: true });
      } catch (cause) {
        console.error('Themes could not be loaded.', cause);
        if (active)
          setMessage(
            chartLocation.kind === 'server'
              ? themeFailure(cause, chartLocation)
              : 'Themes could not be loaded. Reload the page to try again.',
          );
      }
    })();
    return () => {
      active = false;
      loadSequence.current++;
    };
  }, [id, store, load, chartLocation]);
  useEffect(
    () =>
      onThemeChange((event) => {
        void refresh();
        if (event.type === 'themeChanged' && event.id === selectedRef.current && !dirtyRef.current)
          void load(event.id, { keepEdits: true });
      }),
    [refresh, load, dirtyRef],
  );
  const draftFonts = draft.draft?.fonts;
  const fontKey = JSON.stringify(draftFonts ?? []);
  useEffect(() => {
    let active = true;
    const nextFonts = draftFonts ?? [];
    void Promise.all(
      nextFonts.map(async (font) => {
        let bytes = draft.pendingFonts.has(font.assetId)
          ? Promise.resolve(draft.pendingFonts.get(font.assetId) ?? null)
          : assetCache.current.get(font.assetId);
        if (bytes === undefined) {
          bytes = store
            .getAsset(font.assetId)
            .then(async (asset) => (asset ? new Uint8Array(await asset.arrayBuffer()) : null))
            .catch((cause) => {
              assetCache.current.delete(font.assetId);
              throw cause;
            });
          assetCache.current.set(font.assetId, bytes);
        }
        const loaded = await bytes;
        if (!loaded) {
          assetCache.current.delete(font.assetId);
          console.warn(`The font “${font.family}” is no longer stored.`);
          return null;
        }
        if (fontFamilyError(font.family)) return null;
        return { family: font.family, weight: font.weight, style: font.style, bytes: loaded };
      }),
    ).then(
      (faces) => {
        if (active)
          setLoadedFonts((previous) =>
            previous.key === fontKey
              ? previous
              : { key: fontKey, fonts: faces.filter((face) => face !== null) },
          );
      },
      (cause) => {
        console.error('The theme fonts could not be loaded.', cause);
        if (active) {
          setLoadedFonts({ key: fontKey, fonts: EMPTY_FONTS });
          setMessage('The theme fonts could not be loaded. Upload the fonts again.');
        }
      },
    );
    return () => {
      active = false;
    };
  }, [draftFonts, fontKey, draft.pendingFonts, store]);
  useLayoutEffect(() => {
    if (busy || !draft.draft?.id || state !== 'ready' || !focusAfterLoad.current) return;
    focusAfterLoad.current = false;
    if (nameInput.current && !nameInput.current.disabled) nameInput.current.focus();
    else nameField.current?.focus();
  }, [state, busy, draft.draft?.id]);
  function navigate(themeId?: string, notice?: string) {
    routeNotice.current = notice;
    location.hash = themesHash(themeId, back);
  }
  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage(undefined);
    setApplyResult(null);
    try {
      await work();
    } catch (cause) {
      setMessage(themeFailure(cause, chartLocation));
      if (cause instanceof StaleThemeError) setConflict(cause.current ? 'changed' : 'deleted');
    } finally {
      setBusy(false);
    }
  }
  function adoptSaved(theme: StudioTheme, nextMeta: ThemeMeta) {
    draft.accept(theme);
    selectedRef.current = theme.id;
    setSelected(theme.id);
    dirtyRef.current = false;
    setMeta(nextMeta);
    setConflict(null);
    setState('ready');
  }
  async function persistPendingFonts(theme: StudioTheme) {
    // Validate the complete draft before the first asset write.
    parseTheme(theme);
    for (const id of new Set(theme.fonts.map((font) => font.assetId))) {
      const bytes = draft.pendingFonts.get(id);
      if (bytes) await store.putAsset(new Blob([new Uint8Array(bytes)]));
    }
  }
  function copy(source: StudioTheme) {
    void action(async () => {
      const invalidFamily = source.fonts.map((font) => fontFamilyError(font.family)).find(Boolean);
      if (invalidFamily) throw new ThemeFormatError(invalidFamily);
      await persistPendingFonts(source);
      const copied = await duplicateTheme(store, source);
      focusAfterLoad.current = true;
      adoptSaved(copied.theme, copied.meta);
      await refresh();
      navigate(copied.theme.id);
    });
  }
  function duplicate() {
    requestLeave(() => {
      if (draft.saved) copy(draft.saved);
    });
  }
  function saveBlocked(theme: StudioTheme) {
    return (
      busy ||
      uploading ||
      !theme.name.trim() ||
      (Boolean(theme.config.logo) && !theme.config.logo?.alt?.trim()) ||
      theme.fonts.some((font) => fontFamilyError(font.family))
    );
  }
  function save() {
    if (!draft.draft || saveBlocked(draft.draft)) return;
    const theme = draft.draft;
    void action(async () => {
      await persistPendingFonts(theme);
      const saved = await saveTheme(store, theme, meta?.revision ?? null);
      adoptSaved(theme, saved);
      await refresh();
    });
  }
  function applyAll() {
    if (!applyTarget || busy || draft.dirty) return;
    const target = applyTarget;
    const controller = new AbortController();
    applyController.current = controller;
    setBusy(true);
    setMessage(undefined);
    setApplyProgress({ completed: 0, total: target.targets.length });
    setApplyResult(null);
    void applyThemeToAll(target.theme, {
      store: charts,
      themes: store,
      revision: target.revision,
      targets: target.targets,
      location: chartLocation,
      signal: controller.signal,
      onProgress: setApplyProgress,
    })
      .then(
        (result) => {
          if (!controller.signal.aborted) setApplyResult(result);
        },
        (cause) => {
          console.error('Charts could not be updated.', cause);
          if (!controller.signal.aborted)
            setMessage('Charts could not be updated. Reload the page and try again.');
        },
      )
      .finally(() => {
        if (applyController.current === controller) {
          applyController.current = null;
          setApplyTarget(null);
          setApplyProgress(null);
          setBusy(false);
        }
      });
  }
  async function remove() {
    if (!meta) return;
    const deletingMeta = meta;
    let notice: string | undefined;
    setBusy(true);
    setMessage(undefined);
    setApplyResult(null);
    try {
      await deleteTheme(store, deletingMeta.id, deletingMeta.revision);
    } catch (cause) {
      notice = themeFailure(cause, chartLocation);
      setMessage(notice);
      setDeleting(false);
      if (cause instanceof StaleThemeError) {
        setConflict(cause.current ? 'changed' : 'deleted');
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
    focusAfterLoad.current = true;
    navigate('clarity', notice);
  }
  const theme = draft.draft;
  const readonly = !meta?.editable;
  const fromFolder = meta?.source === 'folder';
  const defaultName =
    listing.themes.find((item) => item.id === defaultId && item.selectable)?.name ?? 'Clarity';
  return (
    <div className="flex h-full min-w-desk flex-col">
      <header className="flex h-topbar shrink-0 items-center gap-4 border-b border-line-strong px-4">
        <Brand />
        {theme && (
          <Menu
            label={theme.name}
            trigger={
              <Button variant="ghost" aria-label={`${theme.name}, theme menu`}>
                <span className="min-w-0 max-w-80 truncate">{theme.name}</span>
                <Icon name="caret-down" />
              </Button>
            }
            sections={[
              {
                id: 'theme',
                items: [
                  {
                    id: 'export',
                    label: 'Export theme',
                    isDisabled: saveBlocked(theme),
                    onAction: () => {
                      void action(async () => {
                        const file = await exportThemeFile(
                          store,
                          parseTheme(theme),
                          draft.pendingFonts,
                        );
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
                          isDisabled: !countsReady || fromFolder,
                          detail: fromFolder ? FOLDER_OWNS_THEME : undefined,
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
        {theme && readonly && <Badge>Read-only</Badge>}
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
      {applyResult && (
        <section
          ref={resultsRegion}
          tabIndex={-1}
          aria-label="Theme application results"
          className="px-4 focus-visible:focus-ring"
        >
          <Notice
            title={
              applyResult.notice ??
              `Updated ${applyResult.updated.length} ${applyResult.updated.length === 1 ? 'chart' : 'charts'}.`
            }
            tone={applyResult.failed.length ? 'warning' : 'info'}
          >
            {applyResult.skippedOpenElsewhere.length > 0 && (
              <p>
                Skipped {applyResult.skippedOpenElsewhere.length}{' '}
                {applyResult.skippedOpenElsewhere.length === 1 ? 'chart' : 'charts'} open in another
                tab: {applyResult.skippedOpenElsewhere.map(({ title }) => title).join(', ')}. Close
                them and apply again.
              </p>
            )}
            {applyResult.alreadyCurrent.length > 0 && (
              <p>
                Already up to date:{' '}
                {applyResult.alreadyCurrent.map(({ title }) => title).join(', ')}.
              </p>
            )}
            {applyResult.changed.length > 0 && (
              <p>
                Changed since confirmation:{' '}
                {applyResult.changed.map(({ title }) => title).join(', ')}. Review them and apply
                again.
              </p>
            )}
            {applyResult.failed.length > 0 && (
              <p>
                Could not update {applyResult.failed.length}{' '}
                {applyResult.failed.length === 1 ? 'chart' : 'charts'}:{' '}
                {applyResult.failed.map(({ title }) => title).join(', ')}.
              </p>
            )}
            {[...new Set(applyResult.failed.map(({ message }) => message))].map((message) => (
              <p key={message}>{message}</p>
            ))}
          </Notice>
        </section>
      )}
      <BrowserThemesOffer onCopied={refresh} />
      {(themesUnavailableReason || listing.failed || message) && (
        <section aria-label="Theme notices">
          {themesUnavailableReason && (
            <div className="px-4">
              <Notice isLive={false} title={themesUnavailableReason} />
            </div>
          )}
          {(listing.failed || message) && (
            <div className="px-4">
              <Notice
                title={
                  message ??
                  (chartLocation.kind === 'server'
                    ? words.unavailable
                    : 'Themes could not be loaded. Reload the page to try again.')
                }
                tone="warning"
                actions={
                  conflict && theme ? (
                    <>
                      {conflict === 'changed' && (
                        <Button
                          onPress={() => {
                            setMessage(undefined);
                            void load(theme.id);
                          }}
                        >
                          Reload theme
                        </Button>
                      )}
                      <Button onPress={() => copy(theme)} isDisabled={saveBlocked(theme)}>
                        Save as a copy
                      </Button>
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
            selected={selected}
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
            {draft.dirty && (
              <span className="type-caption ml-auto text-muted">
                Drawn with your unsaved changes
              </span>
            )}
          </div>
          <div className="p-6">
            {opening.visible ? (
              <Loading label="Opening theme" transition={opening.props} />
            ) : state === 'ready' && theme ? (
              <ThemeSheet
                theme={theme}
                dark={dark === 'dark'}
                fonts={loadedFonts.key === fontKey ? loadedFonts.fonts : null}
              />
            ) : state === 'missing' ? (
              <Notice
                title={words.missing}
                actions={<Button onPress={() => navigate()}>Open themes</Button>}
              />
            ) : state === 'unreadable' ? (
              <Notice
                title="This theme cannot be read."
                actions={
                  <Button onPress={() => setDeleting(true)} isDisabled={!countsReady}>
                    Delete theme
                  </Button>
                }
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
                  {countsReady && (
                    <section
                      aria-label="Theme chart usage"
                      aria-busy={updates?.theme !== draft.saved}
                      className="grid gap-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="type-caption text-muted">
                          {updates?.theme === draft.saved
                            ? updates.charts.length
                            : (counts.get(theme.id) ?? 0)}{' '}
                          {(updates?.theme === draft.saved
                            ? updates.charts.length
                            : counts.get(theme.id)) === 1
                            ? 'chart'
                            : 'charts'}
                        </span>
                        {targets.length > 0 && (
                          <Button
                            isDisabled={draft.dirty || busy || uploading}
                            aria-describedby={draft.dirty ? 'apply-theme-help' : undefined}
                            onPress={() => {
                              if (draft.saved)
                                setApplyTarget({
                                  theme: draft.saved,
                                  revision: meta?.revision ?? null,
                                  targets,
                                });
                            }}
                          >
                            Apply to all charts
                          </Button>
                        )}
                      </div>
                      {draft.dirty && targets.length > 0 && (
                        <p id="apply-theme-help" className="type-caption text-muted">
                          Save the theme first.
                        </p>
                      )}
                    </section>
                  )}
                  {readonly && (
                    <Notice
                      isLive={false}
                      title={
                        fromFolder
                          ? `${theme.name} comes from this folder's files and opens read-only.`
                          : `${theme.name} is built in and opens read-only.`
                      }
                      actions={
                        <Button variant="primary" onPress={duplicate} isDisabled={busy}>
                          Duplicate to edit
                        </Button>
                      }
                    />
                  )}
                  <fieldset
                    ref={nameField}
                    aria-label="Theme name"
                    tabIndex={-1}
                    className="focus-visible:focus-ring"
                  >
                    <Field
                      label="Name"
                      layout="stack"
                      error={!theme.name.trim() ? 'Name the theme.' : undefined}
                    >
                      <TextField
                        label="Name"
                        inputRef={nameInput}
                        value={theme.name}
                        isDisabled={readonly || busy}
                        onChange={(name) => draft.setDraft({ ...theme, name })}
                      />
                    </Field>
                  </fieldset>
                  <Checkbox
                    label="Use for new charts"
                    description={
                      folderSetsDefault
                        ? FOLDER_SETS_DEFAULT
                        : `New charts start with ${defaultName} now. Charts you already made keep their theme.`
                    }
                    value={defaultId === theme.id}
                    isDisabled={busy || folderSetsDefault}
                    onChange={(value) => {
                      void action(async () => {
                        await setDefaultTheme(store, value ? theme.id : null);
                        await refresh();
                      });
                    }}
                  />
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
                    pendingFonts={draft.pendingFonts}
                    onPendingFont={draft.addPendingFont}
                    attested={attested}
                    onAttestedChange={setAttested}
                    uploadEpoch={draft.uploadEpoch}
                    onUploadingChange={setUploadingFonts}
                  />
                </TypographySection>
                <BrandSection
                  key={theme.id}
                  theme={theme}
                  disabled={readonly || busy}
                  onChange={draft.setDraft}
                  uploadEpoch={draft.uploadEpoch}
                  onUploadingChange={setUploadingLogo}
                />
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
                    <Button onPress={draft.discard} isDisabled={!draft.dirty || busy || uploading}>
                      Discard changes
                    </Button>
                    <Button
                      variant="primary"
                      onPress={save}
                      isDisabled={!draft.dirty || saveBlocked(theme)}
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
      <DialogPresence>
        {applyTarget && (
          <ApplyAllDialog
            name={applyTarget.theme.name}
            count={applyTarget.targets.length}
            progress={applyProgress}
            onClose={() => setApplyTarget(null)}
            onApply={applyAll}
          />
        )}
      </DialogPresence>
      <Dialog
        title={`Discard changes to “${draft.saved?.name ?? ''}”?`}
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
      <DialogPresence>
        {importing && (
          <ImportThemeDialog
            isOpen={importing}
            onOpenChange={setImporting}
            onImported={(imported) => {
              setImporting(false);
              requestLeave(() => {
                if (imported.id === selectedRef.current) void load(imported.id);
                else navigate(imported.id);
              });
              void refresh();
            }}
          />
        )}
      </DialogPresence>
    </div>
  );
}
