/** Chooses where selected charts go: an active project, no project, or a new project. */
import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { useState } from 'react';
import {
  Autocomplete,
  Input,
  ListBox,
  ListBoxItem,
  SearchField,
  Separator,
  Text,
} from 'react-aria-components';
import { chartCount } from '../charts/bulk-actions';
import { Dialog } from '../ui';

/** What the author picked: a project id, no project, or a new project with this name. */
export type MoveChoice =
  { kind: 'project'; projectId: string } | { kind: 'none' } | { kind: 'new'; name: string };

interface Props {
  charts: readonly ChartMeta[];
  projects: readonly LibraryProject[];
  /** Live chart counts by project id. */
  counts: ReadonlyMap<string, number>;
  pending: boolean;
  error: string;
  onChoose(choice: MoveChoice): void;
  onClose(): void;
}

const INPUT_CLASSES =
  'type-body h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink ' +
  'placeholder:text-muted transition-chrome data-hovered:border-line-strong ' +
  'data-focus-visible:focus-ring [&::-webkit-search-cancel-button]:hidden';
const OPTION_CLASSES = 'option-row min-w-0 text-ink-2 data-focused:text-ink';

/** Archived projects are never offered. Enter on the highlighted row moves; Escape closes. */
export function MovePicker({ charts, projects, counts, pending, error, onChoose, onClose }: Props) {
  const [query, setQuery] = useState('');
  const typed = query.trim();
  const active = projects.filter(
    (p) => !p.archived && p.name.toLowerCase().includes(typed.toLowerCase()),
  );
  const exact = projects.some((p) => p.name.toLowerCase() === typed.toLowerCase());
  const choose = (key: string) => {
    if (pending) return;
    if (key === 'none') onChoose({ kind: 'none' });
    else if (key === 'new') onChoose({ kind: 'new', name: typed });
    else onChoose({ kind: 'project', projectId: key.slice('project:'.length) });
  };
  return (
    <Dialog
      title={`Move ${chartCount(charts.length)} to a project`}
      isOpen
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <Autocomplete inputValue={query} onInputChange={setQuery}>
        <SearchField aria-label="Find a project" autoFocus>
          <Input placeholder="Find a project" className={INPUT_CLASSES} />
        </SearchField>
        <ListBox
          aria-label="Projects"
          onAction={(key) => choose(String(key))}
          className="-mx-4 max-h-80 overflow-y-auto border-y border-line py-1 outline-none"
        >
          {active.map((project) => (
            <ListBoxItem
              key={project.id}
              id={`project:${project.id}`}
              textValue={project.name}
              className={OPTION_CLASSES}
            >
              <Text slot="label" className="min-w-0 wrap-anywhere">
                {project.name}
              </Text>
              <Text slot="description" className="type-data ml-auto pl-4 text-muted">
                {counts.get(project.id) ?? 0}
              </Text>
            </ListBoxItem>
          ))}
          {active.length > 0 && <Separator className="my-1 border-t border-line" />}
          <ListBoxItem id="none" textValue="No project" className={OPTION_CLASSES}>
            No project
          </ListBoxItem>
          <ListBoxItem
            id="new"
            textValue={typed && !exact ? `New project named “${typed}”` : 'New project'}
            className={OPTION_CLASSES}
          >
            <span className="min-w-0 wrap-anywhere">
              {typed && !exact ? `New project named “${typed}”` : 'New project'}
            </span>
          </ListBoxItem>
        </ListBox>
      </Autocomplete>
      {error && (
        <p role="alert" className="type-body text-danger">
          {error}
        </p>
      )}
      <p className="type-caption text-muted">Enter moves · Esc closes</p>
    </Dialog>
  );
}
