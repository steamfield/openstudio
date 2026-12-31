/** Coordinates the chart and theme stores for the application. */
import { FOLDER_CHANGED_MESSAGE } from '@openstudio/library/errors';
import { served } from '@openstudio/library/location';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { openingDefault, rowOwner } from '../assistant/row-default';
import { bootstrapLibrary } from '../charts/bootstrap';
import { startEventsStream } from '../charts/events-stream';
import { announceFolderChanged, onFolderChanged, onLibraryChange } from '../charts/library-events';
import { openSessionOwner, type SessionOwner } from '../opendata/pending-owner';
import { forgetPendingRequest, forgetTabRequests } from '../opendata/pending-request';
import { Brand, StudioActivity } from '../shared/Brand';
import { forgetMember } from '../store/demo-mode';
import { DemoSessionUnavailableError } from '../store/demo-session';
import { enterLibrary } from '../store/library-scope';
import { Button, Notice } from '../ui';
import { CellDraftsProvider } from './CellDrafts';
import { type FolderLibrary, openFolderLibrary } from './folder-library';
import { OpeningFrame, useOpeningStep } from './Opening';

type LibraryStore = Awaited<ReturnType<typeof bootstrapLibrary>> & {
  /** Who this page's private data searches belong to; null when that cannot be verified. */
  pendingOwner: SessionOwner | null;
  rowDefaults?: ReturnType<typeof openingDefault>;
  /** The themes this library stores itself, without a served folder's theme on top. */
  storedThemes: ThemeStore;
};

const StoreContext = createContext<LibraryStore | null>(null);

/** A served account library found another member signed in when it refreshed its credential. */
const MEMBER_CHANGED_MESSAGE =
  'Someone else signed in on this browser. Reload the page to see their charts.';

/** The full-page message for a library that could not be opened at all. */
function LibraryUnavailable() {
  return (
    <main className="type-body mx-auto grid max-w-160 justify-items-start gap-4 px-4 py-8">
      <p className="type-body-large">
        Your charts could not be opened. Reload the page to try again.
      </p>
      <Button variant="primary" onPress={() => location.reload()}>
        Reload
      </Button>
    </main>
  );
}

/**
 * The demo's stopped state: a remembered sign-in the server neither confirmed nor refused. The
 * page opens no library until the person retries or chooses the browser's library.
 */
function AccountUnavailable({
  problem,
  onRetry,
  onContinueSignedOut,
}: {
  problem: string;
  onRetry: () => void;
  onContinueSignedOut: () => void;
}) {
  return (
    <main className="type-body mx-auto grid max-w-160 justify-items-start gap-4 px-4 py-8">
      <Notice tone="warning" isLive={false} title="Your account could not be opened">
        {problem} Try again, or continue signed out to work on charts kept in this browser.
      </Notice>
      <div className="flex gap-2">
        <Button variant="primary" onPress={onRetry}>
          Retry
        </Button>
        <Button onPress={onContinueSignedOut}>Continue signed out</Button>
      </div>
    </main>
  );
}

/** Standalone opening frame for a retry or a document without the initial mark. */
export function StoreOpening() {
  return (
    <div className="grid h-full grid-rows-[auto_1fr]">
      <div className="flex h-topbar items-center gap-4 border-b border-line-strong px-4">
        <Brand />
      </div>
      <div className="grid place-items-center">
        <StudioActivity label="Opening your charts" />
      </div>
    </div>
  );
}

/** Opens the library before mounting its screens or the editor. */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState<LibraryStore | null>(null);
  const [updatedElsewhere, setUpdatedElsewhere] = useState(false);
  const [folderChanged, setFolderChanged] = useState(false);
  useEffect(
    () =>
      onFolderChanged(() => {
        forgetTabRequests();
        setFolderChanged(true);
      }),
    [],
  );
  useEffect(() => {
    // A deleted chart keeps its question in this tab, so Undo brings back both. Once the chart is
    // removed for good, here or in another tab, the question goes too. Listening waits for the
    // library, whose location names the channel.
    if (!library) return;
    const { store } = library;
    return onLibraryChange((id, revision) => {
      if (revision !== null) return;
      store.getMeta(id).then(
        (meta) => {
          if (!meta) forgetPendingRequest(id);
        },
        (error: unknown) =>
          console.warn('Could not check whether a chart with a saved question is gone.', {
            errorClass: error instanceof Error ? error.name : typeof error,
          }),
      );
    });
  }, [library]);
  const [failed, setFailed] = useState(false);
  const [sessionProblem, setSessionProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    // Each attempt, Retry's included, asks the server anew.
    void attempt;
    let active = true;
    let folder: FolderLibrary | null = null;
    // A new window can inherit its opener's sessionStorage. A reload stays in the same tab.
    const navigation = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (window.opener && navigation?.type === 'navigate') forgetTabRequests();
    void bootstrapLibrary({
      onFolderChange: () => {
        if (active) announceFolderChanged();
      },
      onVersionChange: () => {
        if (active) setUpdatedElsewhere(true);
      },
    })
      .then(async (result) => {
        // Before any screen renders, so none can show another owner's search.
        const pendingOwner = await openSessionOwner(result);
        const owner = rowOwner(result.location, result.memberId);
        const rowDefaults = owner ? openingDefault(owner) : undefined;
        return { ...result, pendingOwner, rowDefaults };
      })
      .then(
        async (result) => {
          if (!active) return;
          enterLibrary(result.location);
          folder = openFolderLibrary(result);
          const library = { ...result, storedThemes: result.themes };
          if (!folder) return setLibrary(library);
          // The first screen can be a chart, whose canvas starts at the folder's width.
          await folder.opened;
          if (active) setLibrary({ ...library, themes: folder.themes });
        },
        (cause: unknown) => {
          if (!active) return;
          if (cause instanceof DemoSessionUnavailableError) {
            setSessionProblem(cause.message);
            return;
          }
          // A guard: openStore falls back to memory and later steps are caught, so no other known state gets here.
          console.error('Could not open the chart library.', cause);
          setFailed(true);
        },
      );
    return () => {
      active = false;
      folder?.stop();
    };
  }, [attempt]);
  const reopen = () => {
    setSessionProblem(null);
    setAttempt((count) => count + 1);
  };
  useEffect(() => {
    if (!library || !served(library.location) || !library.token) return;
    return startEventsStream({
      location: library.location,
      token: library.token,
      fetch: globalThis.fetch.bind(globalThis),
    });
  }, [library]);
  const pending = !library && !failed && !sessionProblem;
  useOpeningStep(pending);
  const content = failed ? (
    <LibraryUnavailable />
  ) : sessionProblem ? (
    <AccountUnavailable
      problem={sessionProblem}
      onRetry={reopen}
      onContinueSignedOut={() => {
        forgetMember();
        reopen();
      }}
    />
  ) : !library ? null : (
    <StoreContext.Provider value={library}>
      <CellDraftsProvider>{children}</CellDraftsProvider>
    </StoreContext.Provider>
  );
  return (
    <div className="flex h-screen min-w-0 flex-col bg-canvas type-body text-ink">
      {folderChanged && (
        <section aria-label="Application notice" className="shrink-0 bg-canvas px-4">
          <Notice
            isLive={false}
            title={
              library?.location.kind === 'server' ? MEMBER_CHANGED_MESSAGE : FOLDER_CHANGED_MESSAGE
            }
          />
        </section>
      )}
      {updatedElsewhere && (
        <section aria-label="Application notice" className="shrink-0 bg-canvas px-4">
          <Notice
            isLive={false}
            title="OpenStudio was updated in another tab. Reload to keep saving."
          />
        </section>
      )}
      <div className="relative min-h-0 flex-1 overflow-auto">
        {attempt > 0 ? (
          <OpeningFrame pending={pending} placeholder={<StoreOpening />}>
            {content}
          </OpeningFrame>
        ) : (
          content
        )}
      </div>
    </div>
  );
}

/**
 * Returns the active library, its location and any reason for falling back to memory.
 * @throws Error when called outside the store provider.
 */
export function useChartStore(): LibraryStore {
  const library = useContext(StoreContext);
  if (!library) throw new Error('The library needs a StoreProvider.');
  return library;
}

/** The theme store and the reason it is temporary, if any. */
export function useThemeStore(): { themes: ThemeStore; themesUnavailableReason: string | null } {
  const { themes, themesUnavailableReason } = useChartStore();
  return { themes, themesUnavailableReason };
}
