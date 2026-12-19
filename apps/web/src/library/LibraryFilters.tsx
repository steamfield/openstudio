/** The toolbar's filter buttons: each opens a panel of choices that apply as soon as they are made. */
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { type ReactNode, useState } from 'react';
import { Button, Checkbox, Icon, Popover, RadioGroup } from '../ui';
import { EditedPanel } from './EditedFilter';
import { type FilterNames, STATUS_LABELS } from './FilterTokens';
import type { LibraryQuery } from './query';

interface Choice {
  value: string;
  label: string;
}

/** A button that opens one filter's panel. Any choice closes it unless the panel keeps it open. */
export function FilterPopover({
  label,
  active,
  children,
}: {
  label: string;
  active: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      label={label}
      isOpen={open}
      onOpenChange={setOpen}
      trigger={
        <Button>
          <span className={active ? 'type-body-strong' : undefined}>{label}</span>
          <Icon name="caret-down" />
        </Button>
      }
    >
      {children(() => setOpen(false))}
    </Popover>
  );
}

function ChoiceFilter({
  label,
  options,
  value,
  onChange,
  extra,
}: {
  label: string;
  options: readonly Choice[];
  value: string;
  onChange: (value: string) => void;
  extra?: ReactNode;
}) {
  return (
    <FilterPopover label={label} active={value !== ANY}>
      {(close) => (
        <div className="grid gap-2">
          <RadioGroup
            label={label}
            options={options}
            value={value}
            onChange={(next) => {
              onChange(next);
              close();
            }}
          />
          {extra}
        </div>
      )}
    </FilterPopover>
  );
}

const ANY = 'any';
const NONE = 'none';
const PROJECT = 'project:';

interface FiltersProps {
  query: LibraryQuery;
  onChange: (query: LibraryQuery) => void;
  /** The charts in the place before any filter, whose values the choices are drawn from. */
  scope: readonly ChartMeta[];
  projects: readonly LibraryProject[];
  /** Resolved names, from `useFilterNames`. */
  names: FilterNames;
}

/** The value a radio group shows: the query's own when it is offered, otherwise Any. */
function chosen(choices: readonly Choice[], value: string | undefined): string {
  return value !== undefined && choices.some((choice) => choice.value === value) ? value : ANY;
}

const byLabel = (a: Choice, b: Choice) => a.label.localeCompare(b.label, 'en');

/** Any, No project and the projects the place can hold; Trash also lists archived ones and Examples. */
function projectChoices({ query, scope, projects }: FiltersProps, trash: boolean): Choice[] {
  const offered = projects.filter((p) => !p.archived || trash || query.includeArchived);
  const listed = offered.map((p) => ({ value: PROJECT + p.id, label: p.name })).sort(byLabel);
  const examples = trash && scope.some((chart) => chart.projectId === EXAMPLES_ID);
  return [
    { value: ANY, label: 'Any project' },
    { value: NONE, label: 'No project' },
    ...listed,
    ...(examples ? [{ value: PROJECT + EXAMPLES_ID, label: 'Examples' }] : []),
  ];
}

/** Project, plus Include archived outside Trash, where archived charts are always listed. */
function ProjectFilter(props: FiltersProps) {
  const { query, onChange, names } = props;
  const trash = query.place === 'trash';
  const choices = projectChoices(props, trash);
  const { projectId } = query;
  const value = projectId === undefined ? ANY : projectId === null ? NONE : PROJECT + projectId;
  const archivedChosen = projectId ? names.archived.has(projectId) : false;
  return (
    <ChoiceFilter
      label="Project"
      options={choices}
      value={chosen(choices, value)}
      onChange={(next) =>
        onChange({
          ...query,
          projectId: next === ANY ? undefined : next === NONE ? null : next.slice(PROJECT.length),
        })
      }
      extra={
        trash ? undefined : (
          <Checkbox
            label="Include archived"
            value={query.includeArchived === true}
            onChange={(on) =>
              onChange({
                ...query,
                includeArchived: on || undefined,
                projectId: !on && archivedChosen ? undefined : projectId,
              })
            }
          />
        )
      }
    />
  );
}

function TypeFilter({ query, onChange, scope }: FiltersProps) {
  const types = [...new Set(scope.map((chart) => chart.typeLabel))].sort();
  if (query.typeLabel && !types.includes(query.typeLabel)) types.push(query.typeLabel);
  const choices = [ANY, ...types].map((value) => ({
    value,
    label: value === ANY ? 'Any type' : value,
  }));
  return (
    <ChoiceFilter
      label="Type"
      options={choices}
      value={chosen(choices, query.typeLabel)}
      onChange={(next) => onChange({ ...query, typeLabel: next === ANY ? undefined : next })}
    />
  );
}

const STATUS_CHOICES: Choice[] = [
  { value: ANY, label: 'Any status' },
  ...(Object.entries(STATUS_LABELS) as [string, string][]).map(([value, label]) => ({
    value,
    label,
  })),
];

/** Theme and Edited by appear only when the place holds more than one value to choose between. */
function DetailFilters({ query, onChange, scope, names }: FiltersProps) {
  const themeIds = [...new Set(scope.flatMap((chart) => (chart.themeId ? [chart.themeId] : [])))];
  const themes: Choice[] = [
    { value: ANY, label: 'Any theme' },
    ...themeIds.map((id) => ({ value: id, label: names.themes.get(id) ?? id })).sort(byLabel),
  ];
  const people: Choice[] = [
    { value: ANY, label: 'Anyone' },
    ...[...names.people].map(([value, label]) => ({ value, label })).sort(byLabel),
  ];
  return (
    <>
      {themeIds.length > 1 && (
        <ChoiceFilter
          label="Theme"
          options={themes}
          value={chosen(themes, query.themeId)}
          onChange={(next) => onChange({ ...query, themeId: next === ANY ? undefined : next })}
        />
      )}
      {names.people.size > 0 && (
        <ChoiceFilter
          label="Edited by"
          options={people}
          value={chosen(people, query.personId)}
          onChange={(next) => onChange({ ...query, personId: next === ANY ? undefined : next })}
        />
      )}
    </>
  );
}

/** Project, Type, Status, Edited, Theme and Edited by, each shown only where it can narrow the place. */
export function LibraryFilters(props: FiltersProps) {
  const { query, onChange } = props;
  const { place } = query;
  return (
    <>
      {typeof place !== 'object' && place !== 'examples' && <ProjectFilter {...props} />}
      <TypeFilter {...props} />
      {place !== 'trash' && (
        <>
          <ChoiceFilter
            label="Status"
            options={STATUS_CHOICES}
            value={chosen(STATUS_CHOICES, query.status)}
            onChange={(next) =>
              onChange({
                ...query,
                status: next === ANY ? undefined : (next as 'draft' | 'waiting'),
              })
            }
          />
          <FilterPopover label="Edited" active={query.edited !== undefined}>
            {(close) => (
              <EditedPanel
                value={query.edited}
                now={query.now}
                onChange={(edited) => {
                  onChange({ ...query, edited });
                  close();
                }}
              />
            )}
          </FilterPopover>
          <DetailFilters {...props} />
        </>
      )}
    </>
  );
}
