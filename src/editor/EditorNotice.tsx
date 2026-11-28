import type { JSX } from 'react';
import { Button, Notice } from '../ui';
import { useEditor } from './EditorProvider';
import type { EditorNotice as EditorNoticeState } from './state';

/**
 * The notice row under the top bar. It shows the editor's one notice on every
 * step: info notices are a status, danger notices an alert. A failed save also
 * offers the project download, so the author can keep their work.
 *
 * Lane g contract (phase 3):
 * - The row always renders a polite live region, `role="status"` named
 *   "Notifications", mounted from the first render. It is empty without a
 *   notice and holds the message of an info notice, so screen readers announce
 *   notices that arrive later. A region that mounts already holding its text is
 *   usually not read. Danger notices are alerts and announce themselves.
 * - The visible `<section aria-label="Notification">` mounts only while there is
 *   a notice, as today (`dismissNotice` waits for it to go).
 * - "Download project" follows the notice's source, never `saveStatus`: offer it
 *   when `selectNoticeOffersDownload(notice)` is true. It must stay through the
 *   next edit's pending or successful save and never join another danger notice.
 * - A notice from a failed save is titled "Your changes are not saved in this
 *   browser", its body is the message (drafts.ts:101-104), and its actions are a
 *   primary "Download project" and "Dismiss notification".
 * - Other notices are unchanged.
 */

/** The notice's buttons: the project download after a failed save, then dismiss. */
function NoticeActions({ offersDownload }: { offersDownload: boolean }): JSX.Element {
  const { dispatch, downloadProject } = useEditor();
  return (
    <>
      {offersDownload && <Button onPress={downloadProject}>Download project</Button>}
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
  const { state } = useEditor();
  const offersDownload = notice.tone === 'danger' && state.saveStatus === 'failed';
  return (
    <section aria-label="Notification" className="min-w-0 px-4 lg:col-span-2 lg:row-start-2">
      <Notice
        tone={notice.tone}
        title={notice.message}
        actions={<NoticeActions offersDownload={offersDownload} />}
      />
    </section>
  );
}

/** The notice row under the top bar, showing the editor's notice when there is one. */
export function EditorNotice(): JSX.Element {
  const { state } = useEditor();
  return <>{state.notice && <NoticeRow notice={state.notice} />}</>;
}
