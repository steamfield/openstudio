import type { JSX } from 'react';
import { Button, Notice } from '../ui';
import { useEditor } from './EditorProvider';
import type { EditorNotice as EditorNoticeState } from './state';

/**
 * The notice row under the top bar. It shows the editor's one notice on every
 * step: info notices are a status, danger notices an alert. A failed save also
 * offers the project download, so the author can keep their work.
 */

/** The notice's buttons: the project download after a failed save, then dismiss. */
function NoticeActions({ offersDownload }: { offersDownload: boolean }): JSX.Element {
  const { dispatch, downloadProject } = useEditor();
  const download = () => {
    try {
      downloadProject();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      dispatch({ type: 'noticeShown', message, tone: 'danger' });
    }
  };
  return (
    <>
      {offersDownload && <Button onPress={download}>Download project</Button>}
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
