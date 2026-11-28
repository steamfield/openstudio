import type { JSX } from 'react';
import { Button, Notice } from '../ui';
import { useEditor } from './EditorProvider';
import { selectNoticeOffersDownload } from './selectors';
import type { EditorNotice as EditorNoticeState } from './state';

/**
 * The notice row under the top bar. It shows the editor's one notice on every
 * step: info notices are a status, danger notices an alert. A failed save also
 * offers the project download, so the author can keep their work.
 *
 * - The row always renders a polite live region, `role="status"` named
 *   "Notifications", mounted from the first render. It is empty without a
 *   notice and holds the message of an info notice, so screen readers announce
 *   notices that arrive later. A region that mounts already holding its text is
 *   usually not read. Danger notices are alerts and announce themselves.
 * - The visible `<section aria-label="Notification">` mounts only while there is
 *   a notice (`dismissNotice` waits for it to go).
 * - "Download project" follows the notice's source, never `saveStatus`: it is
 *   offered when `selectNoticeOffersDownload(notice)` is true, so it stays
 *   through the next edit's pending or successful save and never joins another
 *   danger notice.
 * - A notice from a failed save is titled "Your changes are not saved in this
 *   browser", its body is the message (drafts.ts:101-104), and its actions are
 *   "Download project" and "Dismiss notification". The download is the primary
 *   while the save is failing and secondary once a later save works, so the
 *   screen keeps one primary when Proceed returns to primary.
 * - Other notices are titled by their message, with "Dismiss notification" only.
 */

const FAILED_SAVE_TITLE = 'Your changes are not saved in this browser';

/** The notice's buttons: the project download after a failed save, then dismiss. */
function NoticeActions({ offersDownload }: { offersDownload: boolean }): JSX.Element {
  const { state, dispatch, downloadProject } = useEditor();
  // Proceed is demoted only while the save is failing; after that it is the primary again.
  const downloadVariant = state.saveStatus === 'failed' ? 'primary' : 'secondary';
  return (
    <>
      {offersDownload && (
        <Button variant={downloadVariant} onPress={downloadProject}>
          Download project
        </Button>
      )}
      <Button
        variant="ghost"
        icon="close"
        aria-label="Dismiss notification"
        onPress={() => dispatch({ type: 'noticeDismissed' })}
      />
    </>
  );
}

/** The notice and its actions, in a region the specs and assistive tech can find. */
function NoticeRow({ notice }: { notice: EditorNoticeState }): JSX.Element {
  const offersDownload = selectNoticeOffersDownload(notice);
  const actions = <NoticeActions offersDownload={offersDownload} />;
  return (
    <section aria-label="Notification" className="min-w-0 px-4 lg:col-span-2 lg:row-start-2">
      {offersDownload ? (
        <Notice tone={notice.tone} title={FAILED_SAVE_TITLE} actions={actions}>
          {notice.message}
        </Notice>
      ) : (
        <Notice tone={notice.tone} title={notice.message} actions={actions} />
      )}
    </section>
  );
}

/** The notice row under the top bar: the live region, and the notice when there is one. */
export function EditorNotice(): JSX.Element {
  const { state } = useEditor();
  const { notice } = state;
  return (
    <>
      <output aria-label="Notifications" className="sr-only">
        {notice?.tone === 'info' ? notice.message : ''}
      </output>
      {notice && <NoticeRow notice={notice} />}
    </>
  );
}
