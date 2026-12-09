/** Selects chart themes and reports the active library default. */
import { resolveTheme } from '@opendata-ai/openchart-core';
import { chartOf } from '@openstudio/core/spec-kind';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { chartTheme, themeIsCurrent } from '@openstudio/core/theme/chart-theme';
import { StoreFullError } from '@openstudio/library/errors';
import { ThemeNotAllowedError } from '@openstudio/library/theme-errors';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { type JSX, useEffect, useState } from 'react';
import { chartHash, themesHash } from '../../../app/routes';
import { useChartStore, useThemeStore } from '../../../app/StoreProvider';
import { useEditor } from '../../../editor/EditorProvider';
import { ImportThemeDialog } from '../../../theme-editor/ImportThemeDialog';
import { themeFailure } from '../../../theme-editor/theme-failure';
import { onThemeChange } from '../../../themes/theme-events';
import {
  type ListedTheme,
  listThemes,
  setDefaultTheme,
  type ThemeListing,
} from '../../../themes/theme-library';
import { themeWords } from '../../../themes/theme-words';
import { Button, ColorChips, GridList, Notice, Section } from '../../../ui';

interface LoadedThemes {
  listing: ThemeListing;
  defaultId: string | null;
}

/** The default's id only when it names a usable row; Layout never reads the default's body. */
async function loadThemes(themes: ThemeStore): Promise<LoadedThemes> {
  const [listing, id] = await Promise.all([
    listThemes(themes),
    themes.getDefaultId().catch(() => null),
  ]);
  const usable = listing.themes.some((row) => row.id === id && row.selectable);
  return { listing, defaultId: usable ? id : null };
}

const BUILT_IN_ROWS: ListedTheme[] = BUILT_IN_THEMES.map((theme) => ({
  id: theme.id,
  name: theme.name,
  builtIn: true,
  selectable: true,
  unreadable: null,
  swatches: resolveTheme(theme.config).colors.categorical.slice(0, 3),
  theme,
}));

/** The chart's theme snapshot, the themes this browser offers, and their standing conditions. */
export function ThemeSection(): JSX.Element {
  const { themes, themesUnavailableReason } = useThemeStore();
  const { location: chartLocation } = useChartStore();
  const words = themeWords(chartLocation);
  const { state, spec, apply, chartId } = useEditor();
  const project = state.history.present;
  const ref = chartTheme(project).ref;
  const [loaded, setLoaded] = useState<LoadedThemes | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void loadThemes(themes).then((result) => {
        if (active && request === sequence) setLoaded(result);
      });
    };
    const unsubscribe = onThemeChange(refresh);
    refresh();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [themes]);

  const rows = loaded?.listing.themes ?? BUILT_IN_ROWS;
  const current = rows.find((row) => row.id === ref?.id);
  const back = chartHash(chartId, { name: 'visualize', tab: 'layout' });
  const updatedTheme =
    current?.selectable && current.theme && !themeIsCurrent(project, current.theme)
      ? current.theme
      : null;
  const chart = chartOf(spec);
  const color = chart?.encoding.color;
  const hasSeriesColors = color && 'scale' in color && color.scale?.range !== undefined;

  function choose(row: ListedTheme) {
    if (!row.selectable || !row.theme) return;
    const { id, name, config, footer } = row.theme;
    apply({ name: 'theme.apply', input: { theme: { id, name, config, footer } } });
  }

  async function useForNewCharts(id: string) {
    setSaveError(null);
    try {
      await setDefaultTheme(themes, id);
    } catch (cause) {
      if (chartLocation.kind === 'server') setSaveError(themeFailure(cause, chartLocation));
      else if (cause instanceof StoreFullError) {
        setSaveError(words.full);
      } else if (cause instanceof ThemeNotAllowedError) {
        setSaveError(cause.message);
      } else {
        console.error('The default theme could not be saved.', cause);
        setSaveError('The default theme could not be saved. Try again.');
      }
    }
  }

  function note(row: ListedTheme): string {
    return [
      row.id === ref?.id && 'In use',
      row.id === loaded?.defaultId && 'Default for new charts',
      !row.selectable
        ? row.unreadable === 'newer'
          ? 'Needs a newer OpenStudio'
          : "Can't be read"
        : loaded && !row.builtIn && 'Yours',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  return (
    <Section title="Theme">
      {updatedTheme && (
        <Notice
          isLive={false}
          title="Theme updated"
          actions={
            <Button
              onPress={() => {
                if (current) choose(current);
              }}
            >
              Apply theme update
            </Button>
          }
        >
          “{updatedTheme.name}” was updated. Apply it to this chart, or keep its current look.
        </Notice>
      )}
      {loaded && !loaded.listing.failed && ref && !current && (
        <Notice
          isLive={false}
          tone="warning"
          title={words.missingTitle}
          actions={<Button onPress={() => setImportOpen(true)}>Import theme</Button>}
        >
          {words.missingChart(ref.name)}
        </Notice>
      )}
      {loaded?.listing.failed && (
        <Notice
          isLive={false}
          title={
            chartLocation.kind === 'server'
              ? words.unavailable
              : 'Themes could not be loaded. Reload the page to try again.'
          }
        />
      )}
      {themesUnavailableReason !== null && (
        <Notice isLive={false} title={themesUnavailableReason} />
      )}
      {saveError && <Notice tone="danger" title={saveError} />}
      <GridList
        label="Theme"
        items={rows}
        selectedKey={current?.selectable ? current.id : null}
        disabledKeys={rows.filter((row) => !row.selectable).map((row) => row.id)}
        onSelectionChange={(id) => {
          const row = rows.find((row) => row.id === id);
          if (row) choose(row);
        }}
        rowMenu={(row) =>
          row.selectable
            ? [
                ...(row.id !== loaded?.defaultId
                  ? [
                      {
                        label: 'Use for new charts',
                        onAction: () => {
                          void useForNewCharts(row.id);
                        },
                      },
                    ]
                  : []),
                {
                  label: 'Edit theme',
                  onAction: () => {
                    location.hash = themesHash(row.id, back);
                  },
                },
              ]
            : []
        }
        renderRow={(row) => (
          <span className="flex min-w-0 items-center gap-2">
            <ColorChips colors={row.swatches} />
            <span className="type-body min-w-0 flex-1 truncate" title={row.name}>
              {row.name}
            </span>
            {note(row) && (
              <span className="type-caption max-w-1/2 truncate text-muted" title={note(row)}>
                {note(row)}
              </span>
            )}
          </span>
        )}
      />
      <div>
        <Button href={themesHash(current?.selectable ? current.id : 'clarity', back)}>
          Edit themes
        </Button>
      </div>
      {/* Import announces themeChanged; the subscription refreshes this section. */}
      <ImportThemeDialog isOpen={importOpen} onOpenChange={setImportOpen} onImported={() => {}} />
      {hasSeriesColors && (
        <p className="type-caption text-muted">Series colors set in Refine stay as they are.</p>
      )}
    </Section>
  );
}
