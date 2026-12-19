/**
 * The chart's name and actions in the top bar. A popover lets the author move
 * focus between the Name field and the buttons. Escape discards the typed name.
 * On a server-backed chart it also opens the read-only "Last agent edit" dialog.
 */

import { type JSX, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import { Button, Field, Icon, Popover, TextField } from '../ui';
import { useEditor } from './EditorProvider';
import { LastAgentEdit } from './LastAgentEdit';

const ACTION_ROWS = 'grid [&>button]:justify-start [&>button]:data-focused:bg-panel';

function useDocumentName(title: string, rename: (name: string) => void) {
  const [isOpen, setOpen] = useState(false);
  const [name, setName] = useState(title);
  // Escape's keydown sets its flag and the close it causes reads it in the same
  // event, and a close may be reported while already closed, so both flags live
  // in refs rather than render state.
  const isDiscarding = useRef(false);
  const isClosed = useRef(true);
  const actionOnClose = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (isOpen || actionOnClose.current === null) return;
    const run = actionOnClose.current;
    actionOnClose.current = null;
    run();
  }, [isOpen]);

  const changeOpen = (next: boolean) => {
    if (next) {
      isDiscarding.current = false;
      setName(title);
    } else if (!isClosed.current && !isDiscarding.current && name !== title) {
      rename(name);
    }
    isClosed.current = !next;
    setOpen(next);
  };
  const markEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') isDiscarding.current = true;
  };
  const closeThenRun = (run: () => void) => {
    // Actions read the document after the editor commits the typed name.
    actionOnClose.current = run;
    changeOpen(false);
  };
  return { isOpen, name, setName, changeOpen, markEscape, closeThenRun };
}

function DocumentMenuTrigger({ title }: { title: string }): JSX.Element {
  return (
    <Button variant="ghost" aria-label={`${title}, document menu`}>
      <span className="type-body-strong min-w-0 max-w-56 truncate text-ink sm:max-w-80">
        {title}
      </span>
      <span className="flex text-muted">
        <Icon name="caret-down" />
      </span>
    </Button>
  );
}

type Origin = { name: string; href: string };
function ChartActions({
  origin,
  closeThenRun,
  openLastAgentEdit,
}: {
  origin?: Origin;
  closeThenRun(run: () => void): void;
  /** Opens the last agent edit dialog; absent when the chart is not on a server. */
  openLastAgentEdit?: () => void;
}): JSX.Element {
  const { dispatch, duplicateChart, downloadProject, deleteChart } = useEditor();
  const projectFormatId = useId();
  return (
    <div className="grid">
      <div className={ACTION_ROWS}>
        <Button variant="ghost" onPress={() => closeThenRun(duplicateChart)}>
          Duplicate
        </Button>
        <Button
          variant="ghost"
          aria-label="Download project"
          aria-describedby={projectFormatId}
          onPress={() => closeThenRun(downloadProject)}
        >
          Download project
          <span id={projectFormatId} className="type-data ml-auto pl-4 text-muted">
            .studio.json
          </span>
        </Button>
        <Button
          variant="ghost"
          onPress={() => closeThenRun(() => dispatch({ type: 'dialogOpened', dialog: 'json' }))}
        >
          View JSON
        </Button>
        {openLastAgentEdit && (
          <Button variant="ghost" onPress={() => closeThenRun(openLastAgentEdit)}>
            Last agent edit
          </Button>
        )}
      </div>
      <hr className="my-1 border-line" />
      <div className={ACTION_ROWS}>
        <Button
          variant="ghost"
          onPress={() =>
            closeThenRun(() => {
              location.hash = origin?.href ?? '#/';
            })
          }
        >
          {origin ? `Back to ${origin.name}` : 'Back to all charts'}
        </Button>
        <Button variant="ghost" onPress={() => closeThenRun(deleteChart)}>
          <span className="text-danger">Delete chart</span>
        </Button>
      </div>
    </div>
  );
}

/** The title's menu for renaming, copying, downloading and deleting a chart. */
export function DocumentMenu({ origin }: { origin?: Origin }): JSX.Element {
  const { title, rename, state, chartId } = useEditor();
  const { token } = useChartStore();
  const { isOpen, name, setName, changeOpen, markEscape, closeThenRun } = useDocumentName(
    title,
    rename,
  );
  const [isLastEditOpen, setLastEditOpen] = useState(false);
  return (
    <>
      <Popover
        label={title}
        trigger={<DocumentMenuTrigger title={title} />}
        isOpen={isOpen}
        onOpenChange={changeOpen}
      >
        <div className="grid w-60 max-w-full gap-2" onKeyDownCapture={markEscape}>
          <Field label="Name" layout="stack" help="Readers see this title">
            <TextField
              label="Name"
              value={name}
              onChange={setName}
              isDisabled={state.access === 'viewer'}
            />
          </Field>
          <ChartActions
            origin={origin}
            closeThenRun={closeThenRun}
            openLastAgentEdit={token ? () => setLastEditOpen(true) : undefined}
          />
        </div>
      </Popover>
      {token && (
        <LastAgentEdit
          chartId={chartId}
          token={token}
          isOpen={isLastEditOpen}
          onClose={() => setLastEditOpen(false)}
        />
      )}
    </>
  );
}
