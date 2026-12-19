/** Project forms and pickers share one pending state and one inline error. */

import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { useEffect, useState } from 'react';
import { chartCount } from '../charts/bulk-actions';
import { isChartOwnedElsewhere } from '../charts/chart-lock';
import { personName } from '../charts/store-words';
import { Button, Dialog, Field, RadioGroup } from '../ui';
import { ChooseCharts } from './ChooseCharts';
import { MovePicker } from './MovePicker';
import { ProjectForm } from './ProjectForm';
import type { ProjectActions } from './useProjectActions';

type Fate = 'keep' | 'trash';

interface Props {
  project: LibraryProject;
  /** The project's live charts. */
  charts: readonly ChartMeta[];
  memberId?: string;
  pending: boolean;
  error: string;
  onDelete(trash: boolean): void;
  onClose(): void;
}

/** Charts another tab has open, which a trash deletion leaves out. */
function useLockedTitles(charts: readonly ChartMeta[], active: boolean): string[] {
  const [titles, setTitles] = useState<string[]>([]);
  useEffect(() => {
    if (!active) {
      setTitles([]);
      return;
    }
    let current = true;
    void Promise.all(charts.map((c) => isChartOwnedElsewhere(c.id))).then((held) => {
      if (current) setTitles(charts.filter((_, i) => held[i]).map((c) => c.title));
    });
    return () => {
      current = false;
    };
  }, [charts, active]);
  return titles;
}

function quoted(titles: readonly string[]) {
  return titles.map((t) => `“${t}”`).join(', ');
}

/** Asks once what happens to the charts; Undo in the notice reverses either choice. */
export function DeleteProjectDialog(props: Props) {
  const { project, charts, memberId, pending, error, onDelete, onClose } = props;
  const [fate, setFate] = useState<Fate>('keep');
  const locked = useLockedTitles(charts, fate === 'trash');
  const single = charts.length === 1;
  const maker = project.createdBy;
  const someoneElse = maker && maker.id !== memberId;
  const lockedSentence =
    locked.length === 1
      ? `${quoted(locked)} is open in another tab and will stay, in no project.`
      : `${quoted(locked)} are open in another tab and will stay, in no project.`;
  return (
    <Dialog
      title={`Delete ${project.name}?`}
      isOpen
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      actions={
        <>
          <Button onPress={onClose} isDisabled={pending}>
            Cancel
          </Button>
          <Button onPress={() => pending || onDelete(fate === 'trash')}>Delete project</Button>
        </>
      }
    >
      {charts.length ? (
        <Field
          label={`It holds ${chartCount(charts.length)}. What should happen to ${single ? 'it' : 'them'}?`}
          layout="stack"
          help={
            fate === 'keep'
              ? single
                ? 'It stays in All charts.'
                : 'They stay in All charts.'
              : 'You can restore deleted charts for 30 days.'
          }
        >
          <RadioGroup<Fate>
            label="What happens to its charts"
            value={fate}
            onChange={setFate}
            options={[
              {
                value: 'keep',
                label: single ? 'Keep it, in no project' : 'Keep them, in no project',
              },
              { value: 'trash', label: single ? 'Move it to Trash' : 'Move them to Trash' },
            ]}
          />
        </Field>
      ) : (
        <p>It holds no charts.</p>
      )}
      {locked.length > 0 && <p className="type-body text-ink-2">{lockedSentence}</p>}
      {someoneElse && (
        <p className="type-caption text-muted">
          Only {personName(maker)}, who made this project, or an admin can delete it.
        </p>
      )}
      {error && (
        <p role="alert" className="type-body text-danger">
          {error}
        </p>
      )}
    </Dialog>
  );
}

/** Render only the active project dialog, closing it if the target disappears. */
export function ProjectDialogs({ controls }: { controls: ProjectActions }) {
  const { open, current, projects, pending, error, clearError } = controls;
  if (!open) return null;
  const common = { pending, error, onClose: () => controls.show(undefined) };
  if (open.kind === 'create')
    return (
      <ProjectForm
        {...common}
        projects={projects}
        initialName={open.name}
        moving={open.charts?.length}
        onEdit={clearError}
        onSubmit={(values) => void controls.submit(values, open.charts)}
      />
    );
  if (open.kind === 'move')
    return (
      <MovePicker
        {...common}
        charts={open.charts}
        projects={projects}
        counts={controls.counts}
        onChoose={(choice) => controls.choose(open.charts, choice)}
      />
    );
  if (!current) return null;
  if (open.kind === 'rename')
    return (
      <ProjectForm
        {...common}
        project={current}
        projects={projects}
        onEdit={clearError}
        onSubmit={({ name }) => void controls.rename(current, name)}
      />
    );
  if (open.kind === 'delete')
    return (
      <DeleteProjectDialog
        {...common}
        project={current}
        charts={controls.members}
        memberId={controls.memberId}
        onDelete={(trash) => void controls.remove(current, trash)}
      />
    );
  return (
    <ChooseCharts
      {...common}
      project={current}
      charts={controls.charts}
      projects={projects}
      onMove={(selected) => void controls.moveInto(selected, current.id)}
    />
  );
}
