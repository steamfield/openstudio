/** The dock opens and can be dismissed before the assistant bundle arrives. */
import type { ReactNode, Ref } from 'react';
import { useLayoutPrefs, writeLayout } from '../editor/state/browser-settings';
import { Button, LoadingPlaceholder, Menu, useLoadingStage, Working } from '../ui';

/** Keep the heading, status and close button in place while the session connects. */
export function AssistantFrame({
  opening = false,
  panelRef,
  onClose,
  status,
  actions,
  onNewConversation,
  children,
}: {
  opening?: boolean;
  panelRef?: Ref<HTMLElement>;
  onClose(): void;
  status?: ReactNode;
  actions?: ReactNode;
  onNewConversation?: () => void;
  children: ReactNode;
}) {
  const otherSide = useLayoutPrefs().assistantSide === 'left' ? 'right' : 'left';
  return (
    <section
      ref={panelRef}
      aria-label="Assistant"
      className="flex h-full min-h-0 flex-col bg-canvas"
    >
      <header className="flex min-h-10 items-center gap-2 border-b border-line pr-1 pl-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
          <h2 className="type-body-strong text-ink">Assistant</h2>
          {status}
        </div>
        <Menu
          label="Assistant options"
          trigger={
            <Button
              isDisabled={opening}
              variant="ghost"
              icon="overflow"
              aria-label="Assistant options"
            />
          }
          sections={[
            {
              id: 'dock',
              items: [
                {
                  id: 'side',
                  label: `Move to the ${otherSide}`,
                  onAction: () => writeLayout({ assistantSide: otherSide }),
                },
              ],
            },
            ...(onNewConversation
              ? [
                  {
                    id: 'conversation',
                    items: [
                      {
                        id: 'new-conversation',
                        label: 'New conversation',
                        onAction: onNewConversation,
                      },
                    ],
                  },
                ]
              : []),
          ]}
        />
        {actions}
        <Button variant="ghost" icon="close" aria-label="Close the assistant" onPress={onClose} />
      </header>
      {children}
    </section>
  );
}

/** A reserved text area until either the saved conversation or setup is ready. */
export function AssistantPlaceholder({ leaving = false }: { leaving?: boolean }) {
  const stage = useLoadingStage();
  return (
    <div {...stage} className="loading-transition p-3" data-leaving={leaving || undefined}>
      <LoadingPlaceholder layout="text" />
    </div>
  );
}

/** The same dock as the connected panel, with only the controls that work now. */
export function OpeningAssistant({ onClose }: { onClose(): void }) {
  return (
    <AssistantFrame opening onClose={onClose} status={<Working label="Opening assistant" />}>
      <AssistantPlaceholder />
    </AssistantFrame>
  );
}
