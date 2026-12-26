/** The filters in force as removable tokens, with one Clear filters for all of them. */
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { useEffect, useState } from 'react';
import { useThemeStore } from '../app/StoreProvider';
import { onThemeChange } from '../themes/theme-events';
import { listThemes } from '../themes/theme-library';
import { Button } from '../ui';
import type { EditedPeriod, LibraryQuery } from './query';

/** The words filters are shown with, resolved from ids the query holds. */
export interface FilterNames {
  projects: ReadonlyMap<string, string>;
  themes: ReadonlyMap<string, string>;
  people: ReadonlyMap<string, string>;
  /** Archived project ids: turning off Include archived drops a Project filter that names one. */
  archived: ReadonlySet<string>;
}

/** What each Edited choice is called in its menu and token. */
export const EDITED_LABELS: Record<Exclude<EditedPeriod, object>, string> = {
  today: 'Today',
  week: 'Past 7 days',
  month: 'Past 30 days',
  year: 'Past 12 months',
  older: 'Older than 30 days',
};

/** Theme names by id, from the built-ins and this library's themes; a failed read leaves ids bare. */
function useThemeNames(): ReadonlyMap<string, string> {
  const { themes } = useThemeStore();
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    let live = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void listThemes(themes).then((listing) => {
        if (live && request === sequence)
          setNames(new Map(listing.themes.map((theme) => [theme.id, theme.name])));
      });
    };
    const unsubscribe = onThemeChange(refresh);
    refresh();
    return () => {
      live = false;
      unsubscribe();
    };
  }, [themes]);
  return names;
}

/** The filter names the toolbar needs for tokens, and the theme read behind them. */
export function useFilterNames(
  scope: readonly ChartMeta[],
  projects: readonly LibraryProject[],
): FilterNames {
  const themes = useThemeNames();
  const people = new Map<string, string>();
  for (const chart of scope)
    for (const person of [chart.createdBy, chart.updatedBy])
      if (person) people.set(person.id, person.name ?? 'Removed member');
  return {
    projects: new Map([[EXAMPLES_ID, 'Examples'], ...projects.map((p) => [p.id, p.name] as const)]),
    themes,
    people,
    archived: new Set(projects.filter((p) => p.archived).map((p) => p.id)),
  };
}

export const STATUS_LABELS = { draft: 'Draft', waiting: 'Waiting for data' } as const;

/** One active filter and the query without it. */
export interface FilterToken {
  key: string;
  text: string;
  without: LibraryQuery;
}

/** The query with every filter removed; the place, search and sort stay. */
export function withoutFilters(query: LibraryQuery): LibraryQuery {
  const { place, now, memberId, search, sort } = query;
  return { place, now, memberId, search, sort };
}

/** Every filter the query sets, in the order the toolbar's buttons run. */
export function filterTokens(query: LibraryQuery, names: FilterNames): FilterToken[] {
  const tokens: FilterToken[] = [];
  const add = (key: string, text: string, clear: Partial<LibraryQuery>) =>
    tokens.push({ key, text, without: { ...query, [key]: undefined, ...clear } });
  if (query.projectId !== undefined)
    add(
      'projectId',
      `Project: ${query.projectId === null ? 'No project' : (names.projects.get(query.projectId) ?? 'Removed project')}`,
      {},
    );
  if (query.includeArchived)
    add(
      'includeArchived',
      'Include archived',
      query.projectId && names.archived.has(query.projectId) ? { projectId: undefined } : {},
    );
  if (query.typeLabel !== undefined) add('typeLabel', `Type: ${query.typeLabel}`, {});
  if (query.status !== undefined) add('status', `Status: ${STATUS_LABELS[query.status]}`, {});
  if (query.edited !== undefined)
    add(
      'edited',
      `Edited: ${typeof query.edited === 'object' ? `${query.edited.from} to ${query.edited.to}` : EDITED_LABELS[query.edited]}`,
      {},
    );
  if (query.themeId !== undefined)
    add('themeId', `Theme: ${names.themes.get(query.themeId) ?? query.themeId}`, {});
  if (query.personId !== undefined)
    add('personId', `Edited by: ${names.people.get(query.personId) ?? 'Removed member'}`, {});
  return tokens;
}

/** Removable filter tokens followed by Clear filters; nothing when no filter is set. */
export function FilterTokens({
  tokens,
  onRemove,
  onClear,
}: {
  tokens: readonly FilterToken[];
  onRemove: (next: LibraryQuery) => void;
  onClear: () => void;
}) {
  if (!tokens.length) return null;
  return (
    <ul aria-label="Active filters" className="mt-2 flex flex-wrap items-center gap-2">
      {tokens.map((token) => (
        <li
          key={token.key}
          className="type-label inline-flex items-center gap-1 rounded-xs border border-line-strong bg-panel pl-2 text-ink"
        >
          {token.text}
          <Button
            variant="ghost"
            icon="close"
            aria-label={`Remove ${token.text}`}
            onPress={() => onRemove(token.without)}
          />
        </li>
      ))}
      <li>
        <Button variant="text" onPress={onClear}>
          Clear filters
        </Button>
      </li>
    </ul>
  );
}
