/** The editor's inline notices and the actions that recover from failed saves. */

import type { StudioProject } from '@openstudio/core/project';
import { brokenSteps } from '@openstudio/core/recipe/broken';
import { replaceNotice } from '@openstudio/core/replace-notice';
import { type HTMLAttributes, type JSX, type ReactNode, useEffect, useRef, useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import { storeWords } from '../charts/store-words';
import { Button, Disclosure, Notice } from '../ui';
import { useEditor } from './EditorProvider';
import { RepeatFixes } from './RepeatFixes';
import { StalePreparationNotice } from './StalePreparationNotice';
import {
  selectActionVariant,
  selectNoticeOffersDownload,
  selectRecipeNotice,
} from './state/selectors';
import type { EditorNoticeAction, EditorNotice as EditorNoticeState } from './state/state';

/** Shared appearance for notice actions that open another page. */
const NOTICE_LINK_CLASS =
  'type-label inline-flex h-control items-center rounded-xs border border-transparent px-3 text-ink-2 no-underline transition-chrome hover:bg-panel hover:text-ink focus-visible:focus-ring';

function DownloadProject(): JSX.Element {
  const { downloadProject, primaryAction } = useEditor();
  return (
    <Button
      variant={selectActionVariant(primaryAction, 'downloadProject')}
      onPress={downloadProject}
    >
      Download project
    </Button>
  );
}

function NoticeActionButton({ action }: { action: EditorNoticeAction }): JSX.Element {
  const { dispatch, navigate, undo, state } = useEditor();
  if (action === 'goToData')
    return <Button onPress={() => navigate({ name: 'data' })}>Go to Data</Button>;
  if (action === 'downloadProject') return <DownloadProject />;
  if (action === 'undo')
    return (
      <Button isDisabled={state.access === 'viewer'} onPress={undo}>
        Undo this change
      </Button>
    );
  return (
    <Button onPress={() => dispatch({ type: 'dialogOpened', dialog: 'json' })}>View JSON</Button>
  );
}

function formatEditTime(at: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(at);
}

function StorageFullNotice(): JSX.Element {
  const { location } = useChartStore();
  const { retrySave, state } = useEditor();
  const unsavedTime = state.unsavedSince === null ? null : formatEditTime(state.unsavedSince);
  return (
    <Notice
      tone="danger"
      title={storeWords(location).full}
      actions={
        <>
          <DownloadProject />
          <Button onPress={retrySave}>Try saving again</Button>
          <a href="#/" target="_blank" rel="noopener noreferrer" className={NOTICE_LINK_CLASS}>
            Open library
          </a>
        </>
      }
    >
      {unsavedTime && (
        <>
          <span>Edits since {unsavedTime} are only in this tab.</span>{' '}
        </>
      )}
      <span>Download the project to keep {unsavedTime ? 'them' : 'your unsaved edits'}.</span>
    </Notice>
  );
}

function ConflictNotice(): JSX.Element {
  const { location } = useChartStore();
  const { resolveConflict, state } = useEditor();
  return (
    <Notice
      tone="danger"
      title={
        state.notice?.source === 'conflict' ? state.notice.message : storeWords(location).conflict
      }
      actions={
        <>
          <Button onPress={() => resolveConflict('reload')}>Load the newer version</Button>
          <Button onPress={() => resolveConflict('keep')}>Keep this tab's version</Button>
        </>
      }
    >
      Loading the latest chart discards this tab’s edits. Keeping this tab replaces the entire chart
      at revision {state.conflictRevision}.
    </Notice>
  );
}

/** Keeps recovery actions only while the refused project remains current. */
function RepeatNoticeActions({
  repeats,
}: {
  repeats: NonNullable<EditorNoticeState['repeats']>;
}): JSX.Element | null {
  const { state, dispatch } = useEditor();
  const present = state.history.present;
  const [project, setProject] = useState<StudioProject | null>(present);
  if (project && project !== present) setProject(null);
  if (project !== present) return null;
  return <RepeatFixes {...repeats} onApplied={() => dispatch({ type: 'noticeDismissed' })} />;
}

function NoticeContent({ notice }: { notice: EditorNoticeState }): JSX.Element {
  const { location } = useChartStore();
  const { dispatch, state, retrySave } = useEditor();
  // Every notice from the notice row closed before; the stopped, storage-full and conflict
  // notices are drawn elsewhere and stay until the author acts.
  const onDismiss = () => dispatch({ type: 'noticeDismissed' });
  if (!selectNoticeOffersDownload(notice)) {
    return (
      <Notice
        tone={notice.tone}
        isLive={notice.tone !== 'info'}
        onDismiss={onDismiss}
        title={notice.message}
        actions={
          (notice.repeats || notice.actions?.length) && (
            <>
              {notice.repeats && <RepeatNoticeActions repeats={notice.repeats} />}
              {notice.actions?.map((action) => (
                <NoticeActionButton key={action} action={action} />
              ))}
            </>
          )
        }
      >
        {(notice.body || notice.details) && (
          <>
            {notice.body}
            {notice.details && (
              <Disclosure label="Details">
                {notice.details.map((detail, index) => (
                  <p key={`${index}:${detail}`}>{detail}</p>
                ))}
              </Disclosure>
            )}
          </>
        )}
      </Notice>
    );
  }
  const recovered = notice.kind === 'full';
  return (
    <Notice
      tone={recovered ? 'info' : notice.tone}
      isLive={!recovered}
      onDismiss={onDismiss}
      title={recovered ? 'Your changes are saved' : storeWords(location).notSaved}
      actions={
        <>
          {notice.kind === 'retryable' && state.access === 'owner' && (
            <Button onPress={retrySave}>Try again</Button>
          )}
          <DownloadProject />
        </>
      }
    >
      {!recovered && notice.message}
    </Notice>
  );
}

/** A number that rises each time `notice` changes identity, for keying what each notice mounts. */
function useNoticeSerial(notice: EditorNoticeState | null): number {
  const [seen, setSeen] = useState({ notice, serial: 0 });
  if (seen.notice !== notice) {
    const next = { notice, serial: seen.serial + 1 };
    setSeen(next);
    return next.serial;
  }
  return seen.serial;
}

/** A fresh serial owns a fresh countdown; interaction preserves its remaining time. */
function ExportNoticeTimer({
  notice,
  children,
}: {
  notice: EditorNoticeState;
  children: ReactNode;
}): JSX.Element {
  const { dispatch } = useEditor();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const remaining = useRef(3000);
  const expires = notice.source === 'export' && notice.tone === 'info';
  useEffect(() => {
    if (!expires || hovered || focused) return;
    const started = Date.now();
    const timer = setTimeout(() => dispatch({ type: 'noticeDismissed' }), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - started));
    };
  }, [expires, hovered, focused, dispatch]);
  const interactionHandlers: HTMLAttributes<HTMLDivElement> = {
    onMouseEnter: () => setHovered(true),
    onMouseLeave: () => setHovered(false),
    onFocusCapture: () => setFocused(true),
    onBlurCapture: (event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    },
  };
  return (
    <div className="min-w-0" {...interactionHandlers}>
      {children}
    </div>
  );
}

/** Keep a second notice if it names any loss the standing banner does not cover. */
function repeatsStackProblem(project: StudioProject, message: string): boolean {
  const broken = brokenSteps(project.source, project.recipe);
  const [problem] = broken;
  return (
    broken.length === 1 &&
    problem.step.kind === 'stack' &&
    problem.step.owner === 'columns' &&
    problem.missing.length === 1 &&
    message === replaceNotice(project, [])
  );
}

/** Announces new notices through a mounted status region or the visible alert. */
export function EditorNotice(): JSX.Element {
  const { state, dispatch, stalePreparation } = useEditor();
  const recipeProblem = selectRecipeNotice(state.history.present, stalePreparation);
  const { notice, cellDraftNotice } = state;
  const { location } = useChartStore();
  const words = storeWords(location);
  const signedOut = state.signedOut && 'signedOut' in words ? words.signedOut : undefined;
  const stopped = signedOut ?? words.stopped;
  const serial = useNoticeSerial(notice);
  const exportReady = notice?.source === 'export' && notice.tone === 'info';
  const showsStorageFull = state.saveFailureKind === 'full';
  const showsConflict = state.saveStatus === 'conflict' || notice?.source === 'conflict';
  const otherNotice =
    (recipeProblem &&
      notice?.source === 'edit' &&
      repeatsStackProblem(state.history.present, notice.message)) ||
    notice?.socialLoss ||
    notice?.source === 'conflict' ||
    (showsStorageFull && notice?.source === 'save')
      ? null
      : notice;
  const timedNotice = otherNotice && (
    <ExportNoticeTimer key={serial} notice={otherNotice}>
      <NoticeContent notice={otherNotice} />
    </ExportNoticeTimer>
  );
  return (
    <>
      <output aria-label="Notifications" className="sr-only">
        <span key={serial}>{notice?.tone === 'info' ? notice.message : ''}</span>
      </output>
      {(state.storeStopped ||
        showsStorageFull ||
        showsConflict ||
        cellDraftNotice ||
        (otherNotice && !exportReady) ||
        recipeProblem) && (
        <section aria-label="Notification" className="min-w-0 px-4 col-span-2 row-start-2">
          {state.storeStopped && (
            <Notice
              tone="warning"
              title={stopped.title}
              actions={
                signedOut && (
                  <a href="/sign-in" target="_blank" rel="noopener" className={NOTICE_LINK_CLASS}>
                    {signedOut.action}
                  </a>
                )
              }
            >
              {stopped.body}
            </Notice>
          )}
          {showsStorageFull && <StorageFullNotice />}
          {showsConflict && <ConflictNotice />}
          {cellDraftNotice && (
            <div className="max-h-40 overflow-y-auto wrap-anywhere">
              <Notice
                tone="warning"
                title={cellDraftNotice.message}
                onDismiss={() => dispatch({ type: 'cellDraftDismissed' })}
              >
                {cellDraftNotice.body}
              </Notice>
            </div>
          )}
          {recipeProblem && <StalePreparationNotice problem={recipeProblem} />}
          {!exportReady && timedNotice}
        </section>
      )}
      {otherNotice && exportReady && (
        <section
          aria-label="Notification"
          className="fixed bottom-4 left-1/2 z-10 w-80 -translate-x-1/2 bg-canvas px-2"
        >
          {timedNotice}
        </section>
      )}
    </>
  );
}
