import { formatAppRoute, STEP_LABELS } from '../app/routes';
import { LibraryTopBar } from './LibraryTopBar';

/** The document title and the three authoring steps above intake; Data keeps the destination project. */
export function NewChartTopBar({ projectId }: { projectId?: string } = {}) {
  const step = 'type-body-strong inline-flex min-h-topbar items-center border-b-2';
  return (
    <LibraryTopBar>
      <span className="type-body-strong text-ink">Untitled chart</span>
      <nav aria-label="Steps" className="-my-1 flex gap-6 self-stretch sm:mx-auto">
        <a
          href={formatAppRoute({ name: 'new', projectId })}
          aria-current="step"
          className={`${step} border-accent text-ink no-underline focus-visible:focus-ring`}
        >
          {STEP_LABELS.data}
        </a>
        <span className={`${step} border-transparent text-muted`}>{STEP_LABELS.visualize}</span>
        <span className={`${step} border-transparent text-muted`}>{STEP_LABELS.publish}</span>
      </nav>
    </LibraryTopBar>
  );
}

/** Shown below the editor's minimum width on both intake screens. */
export function EditorWidthNote() {
  return (
    <p className="type-body text-ink-2 lg:hidden">
      The chart editor needs a window at least 1024 pixels wide. In a narrower window it scrolls
      sideways.
    </p>
  );
}
