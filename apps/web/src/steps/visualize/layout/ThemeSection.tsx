import { chartOf } from '@openstudio/core/spec-kind';
import { chartTheme, themeIsCurrent } from '@openstudio/core/theme/chart-theme';
import { StoreFullError } from '@openstudio/library/errors';
import { type JSX, useEffect, useState } from 'react';
import { useThemeStore } from '../../../app/StoreProvider';
import { useEditor } from '../../../editor/EditorProvider';
import type { ThemeStore } from '../../../store/theme-types';
import {
  defaultTheme,
  type ListedTheme,
  listThemes,
  setDefaultTheme,
  type ThemeListing,
} from '../../../themes/theme-library';
import { Button, ColorStrip, GridList, Notice, Section } from '../../../ui';

interface LoadedThemes {
  listing: ThemeListing;
  defaultId: string | null;
  newerIds: Set<string>;
}

async function loadThemes(themes: ThemeStore): Promise<LoadedThemes> {
  const [listing, theme] = await Promise.all([listThemes(themes), defaultTheme(themes)]);
  // listThemes intentionally omits metadata. Only unreadable rows need their format status.
  const statuses = await Promise.allSettled(
    listing.themes
      .filter((row) => !row.selectable)
      .map(async (row) => ({
        id: row.id,
        status: (await themes.get(row.id))?.meta.status,
      })),
  );
  const newerIds = new Set<string>();
  for (const result of statuses) {
    if (result.status === 'fulfilled') {
      if (result.value.status === 'newer') newerIds.add(result.value.id);
    }
  }
  const failures = statuses.flatMap((result) =>
    result.status === 'rejected' ? [result.reason] : [],
  );
  if (failures.length > 0) {
    console.error('This browser could not load theme metadata.', failures);
    listing.failed = true;
  }
  return { listing, defaultId: theme?.id ?? null, newerIds };
}

/** The chart's theme snapshot, the themes this browser offers, and their standing conditions. */
export function ThemeSection(): JSX.Element {
  const { themes, themesUnavailableReason } = useThemeStore();
  const { state, spec, apply } = useEditor();
  const project = state.history.present;
  const ref = chartTheme(project).ref;
  const [loaded, setLoaded] = useState<LoadedThemes | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadThemes(themes).then((result) => {
      if (active) setLoaded(result);
    });
    return () => {
      active = false;
    };
  }, [themes]);

  const rows = loaded?.listing.themes ?? [];
  const current = rows.find((row) => row.id === ref?.id);
  const updatedTheme =
    current?.selectable && current.theme && !themeIsCurrent(project, current.theme)
      ? current.theme
      : null;
  const chart = chartOf(spec);
  const color = chart?.encoding.color;
  const hasSeriesColors = color && 'scale' in color && color.scale?.range !== undefined;

  function choose(row: ListedTheme) {
    if (!row.selectable || !row.theme) return;
    if (row.id === ref?.id && themeIsCurrent(project, row.theme)) return;
    const { id, name, config, footer } = row.theme;
    apply({ name: 'theme.apply', input: { theme: { id, name, config, footer } } });
  }

  async function useForNewCharts(id: string) {
    setSaveError(null);
    try {
      await setDefaultTheme(themes, id);
      setLoaded(await loadThemes(themes));
    } catch (cause) {
      if (cause instanceof StoreFullError) {
        setSaveError(
          'The theme was not saved. This browser is out of space; delete charts or themes.',
        );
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
        ? loaded?.newerIds.has(row.id)
          ? 'Needs a newer OpenStudio'
          : "Can't be read"
        : !row.builtIn && 'Yours',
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
      {loaded && ref && !current && (
        <Notice isLive={false} tone="warning" title="Theme not in this browser">
          This chart uses “{ref.name}”, which is not in this browser. It keeps its look. Import the
          theme or choose another to change it.
        </Notice>
      )}
      {loaded?.listing.failed && (
        <Notice isLive={false} title="Themes could not be loaded. Reload the page to try again." />
      )}
      {themesUnavailableReason !== null && (
        <Notice isLive={false} title="Themes are temporary">
          {themesUnavailableReason}
        </Notice>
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
          row.selectable && row.id !== loaded?.defaultId
            ? [
                {
                  label: 'Use for new charts',
                  onAction: () => {
                    void useForNewCharts(row.id);
                  },
                },
              ]
            : []
        }
        renderRow={(row) => (
          <span className="flex min-w-0 items-center gap-2">
            <ColorStrip colors={row.swatches} count={3} />
            <span className="grid min-w-0 gap-1">
              <span className="type-body">{row.name}</span>
              {note(row) && <span className="type-caption text-muted">{note(row)}</span>}
            </span>
          </span>
        )}
      />
      {hasSeriesColors && (
        <p className="type-caption text-muted">Series colors set in Refine stay as they are.</p>
      )}
    </Section>
  );
}
