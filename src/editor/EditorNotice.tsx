import { type JSX, useState } from 'react';
import { Button, Notice } from '../ui';
import { useEditor } from './EditorProvider';
import { selectActionVariant, selectNoticeOffersDownload } from './selectors';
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
 *   usually not read. It is the only status region for an info notice, whose
 *   visible Notice has no live role so the message is read once. Danger notices
 *   are alerts and announce themselves.
 * - Each new notice object mounts afresh: the visible notice and the live
 *   region's message are keyed by a serial that rises whenever `state.notice`
 *   changes identity. A replacing notice never reuses the element (and its role)
 *   of the one before, and a repeated identical message is announced again. A
 *   save that keeps failing with the same message keeps its notice object
 *   (`saveFailed`), so it is announced once and focus inside it stays.
 * - The visible `<section aria-label="Notification">` mounts only while there is
 *   a notice (`dismissNotice` waits for it to go).
 * - "Download project" follows the notice's source, never `saveStatus`: it is
 *   offered when `selectNoticeOffersDownload(notice)` is true, so it stays
 *   through the next edit's pending or successful save and never joins another
 *   danger notice.
 * - A notice from a failed save is titled "Your changes are not saved in this
 *   browser", its body is the message (drafts.ts:101-104), and its actions are
 *   "Download project" and "Dismiss notification". The download is the primary
 *   while `primaryAction` is `downloadProject`, which holds through the pending
 *   save of each edit while storage stays full, and secondary once a later save
 *   works. Every other candidate compares against the same value, so the screen
 *   keeps one primary.
 * - Other notices are titled by their message, with "Dismiss notification" only.
 */

const FAILED_SAVE_TITLE = 'Your changes are not saved in this browser';

/** The notice's buttons: the project download after a failed save, then dismiss. */
function NoticeActions({ offersDownload }: { offersDownload: boolean }): JSX.Element {
  const { dispatch, downloadProject, primaryAction } = useEditor();
  return (
    <>
      {offersDownload && (
        <Button
          variant={selectActionVariant(primaryAction, 'downloadProject')}
          onPress={downloadProject}
        >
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
  const isLive = notice.tone !== 'info';
  return (
    <section aria-label="Notification" className="min-w-0 px-4 lg:col-span-2 lg:row-start-2">
      {offersDownload ? (
        <Notice tone={notice.tone} isLive={isLive} title={FAILED_SAVE_TITLE} actions={actions}>
          {notice.message}
        </Notice>
      ) : (
        <Notice tone={notice.tone} isLive={isLive} title={notice.message} actions={actions} />
      )}
    </section>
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

/** The notice row under the top bar: the live region, and the notice when there is one. */
export function EditorNotice(): JSX.Element {
  const { state } = useEditor();
  const { notice } = state;
  const serial = useNoticeSerial(notice);
  return (
    <>
      <output aria-label="Notifications" className="sr-only">
        <span key={serial}>{notice?.tone === 'info' ? notice.message : ''}</span>
      </output>
      {notice && <NoticeRow key={serial} notice={notice} />}
    </>
  );
}
