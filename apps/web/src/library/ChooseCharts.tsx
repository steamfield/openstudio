/** Picks charts from across the library to move into one project, for Move charts here. */
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { useState } from 'react';
import {
  Autocomplete,
  Input,
  ListBox,
  ListBoxItem,
  SearchField,
  type Selection,
  Text,
} from 'react-aria-components';
import { chartCount } from '../charts/bulk-actions';
import { Button, Dialog, Icon } from '../ui';

interface Props {
  project: LibraryProject;
  charts: readonly ChartMeta[];
  projects: readonly LibraryProject[];
  pending: boolean;
  error: string;
  onMove(charts: readonly ChartMeta[]): void;
  onClose(): void;
}

const INPUT_CLASSES =
  'type-body h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink ' +
  'placeholder:text-muted transition-chrome data-hovered:border-line-strong ' +
  'data-focus-visible:focus-ring [&::-webkit-search-cancel-button]:hidden';
const OPTION_CLASSES =
  'group option-row min-w-0 py-1 text-ink-2 data-focused:text-ink data-selected:type-body-strong data-selected:text-ink';

/** Every live chart outside this project and Examples, newest edit first; the choice survives searching. */
export function ChooseCharts({
  project,
  charts,
  projects,
  pending,
  error,
  onMove,
  onClose,
}: Props) {
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const candidates = charts
    .filter(
      (c) => c.deletedAt === undefined && c.projectId !== project.id && c.projectId !== EXAMPLES_ID,
    )
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const wanted = query.trim().toLowerCase();
  const shown = candidates.filter((c) => c.title.toLowerCase().includes(wanted));
  const picked = candidates.filter((c) => chosen.has(c.id));
  const select = (keys: Selection) => {
    const visible = new Set(shown.map((c) => c.id));
    // Rows hidden by the search keep their choice.
    const kept = [...chosen].filter((id) => !visible.has(id));
    const next = keys === 'all' ? [...visible] : [...keys].map(String);
    setChosen(new Set([...kept, ...next]));
  };
  const move = () => {
    if (picked.length && !pending) onMove(picked);
  };
  return (
    <Dialog
      title={`Move charts to ${project.name}`}
      isOpen
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      actions={
        <>
          <Button onPress={onClose} isDisabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onPress={move} isDisabled={!picked.length}>
            {picked.length ? `Move ${chartCount(picked.length)} here` : 'Move charts here'}
          </Button>
        </>
      }
    >
      <Autocomplete inputValue={query} onInputChange={setQuery}>
        <SearchField aria-label="Search charts to move" autoFocus>
          <Input placeholder="Search by title" className={INPUT_CLASSES} />
        </SearchField>
        <ListBox
          aria-label="Charts to move"
          selectionMode="multiple"
          selectedKeys={new Set([...chosen].filter((id) => shown.some((c) => c.id === id)))}
          onSelectionChange={select}
          className="-mx-4 max-h-80 overflow-y-auto border-y border-line py-1 outline-none"
          renderEmptyState={() => (
            <p className="type-body px-4 py-2 text-muted">
              {candidates.length ? 'No charts match.' : 'Every chart is already here.'}
            </p>
          )}
        >
          {shown.map((chart) => (
            <ListBoxItem
              key={chart.id}
              id={chart.id}
              textValue={chart.title}
              className={OPTION_CLASSES}
            >
              <span className="grid size-4 shrink-0 place-items-center border border-line-control group-data-selected:border-ink group-data-selected:bg-ink group-data-selected:text-canvas">
                <span className="hidden group-data-selected:flex">
                  <Icon name="check" />
                </span>
              </span>
              <span className="grid min-w-0 gap-0.5">
                <Text slot="label" className="wrap-anywhere">
                  {chart.title}
                </Text>
                <Text slot="description" className="type-caption text-muted">
                  {(chart.projectId && names.get(chart.projectId)) || 'No project'}
                </Text>
              </span>
            </ListBoxItem>
          ))}
        </ListBox>
      </Autocomplete>
      {error && (
        <p role="alert" className="type-body text-danger">
          {error}
        </p>
      )}
    </Dialog>
  );
}
