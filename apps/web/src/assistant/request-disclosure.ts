/** Describes the request Send or Suggest would make, for the setup card, popover and dialog. */
import type { AssistantView, SentPreview } from './assistant-session';

/** What the next press sends. */
export type RequestOperation = 'findData' | 'reviseData' | 'edit' | 'suggest';

/** The state Send reads, with the body the session would build for `operation`. */
export interface DisclosureState {
  operation: RequestOperation;
  view: AssistantView;
  preview: SentPreview;
}

/** One pending request, in the author's words and as sent when the body can be built exactly. */
export interface RequestDisclosure {
  operation: RequestOperation;
  provider?: string;
  route: 'direct' | 'workspace';
  parts: SentPreview['parts'];
  body?: string;
}

/** The operation Send performs. A hidden review leaves Send an ordinary chart request. */
export function pendingOperation(view: AssistantView, suggesting: boolean): RequestOperation {
  if (suggesting) return 'suggest';
  if (!view.findData || view.findData.visibility === 'hidden') return 'edit';
  return view.findData.request.revision ? 'reviseData' : 'findData';
}

export function requestDisclosure({
  operation,
  view,
  preview,
}: DisclosureState): RequestDisclosure {
  return {
    operation,
    route:
      view.connection.state === 'connected' && view.connection.organization
        ? 'workspace'
        : 'direct',
    parts: preview.parts,
    ...(preview.body === undefined ? {} : { body: preview.body }),
  };
}
