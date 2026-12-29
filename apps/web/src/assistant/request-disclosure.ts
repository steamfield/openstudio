/** Describes the pending action without reading keys or starting a request. */
import { PROVIDERS } from '@openstudio/assistant/providers';
import { findDataPrivacyCopy } from './assistant-copy';
import type { AssistantView, SentPreview } from './assistant-session';

/** What the next press sends. */
export type RequestOperation = 'findData' | 'reviseData' | 'edit' | 'suggest';

/** Compact surfaces need only a summary. The dialog supplies the session's exact preview. */
export interface DisclosureState {
  operation: RequestOperation;
  view: Pick<AssistantView, 'connection' | 'findData' | 'organization'> &
    Partial<
      Pick<AssistantView, 'readOnly' | 'running' | 'restoring' | 'transcript' | 'rowRestriction'>
    >;
  preview?: SentPreview;
}

/** The destination, content and optional first POST of a single action. */
export interface RequestDisclosure extends SentPreview {
  operation: RequestOperation;
  provider?: string;
  route: 'direct' | 'workspace';
  summary: string;
  blocked?: string;
}

/** The operation Send performs. A hidden review leaves Send an ordinary chart request. */
export function pendingOperation(view: AssistantView, suggesting: boolean): RequestOperation {
  if (suggesting) return 'suggest';
  if (!view.findData || view.findData.visibility === 'hidden') return 'edit';
  return view.findData.request.revision ? 'reviseData' : 'findData';
}

function unavailable({ operation, view }: DisclosureState) {
  if (view.readOnly) return 'This chart is read-only in this tab.';
  if (view.organization?.status === 'unavailable' || view.organization?.error)
    return 'Workspace settings are unavailable. Reopen the assistant to try again.';
  if (view.running || view.findData?.running || view.findData?.checking || view.restoring)
    return 'Wait for the current request to finish.';
  if (
    (operation === 'findData' || operation === 'reviseData') &&
    view.findData?.needs === 'opendata'
  )
    return 'Connect OpenData to send.';
  if (view.connection.state !== 'connected') return 'Connect a provider to see the request body.';
  if (!view.connection.model) return 'Choose a model to send.';
}

function summary({ operation, view }: DisclosureState, provider: string, workspace: boolean) {
  if (operation === 'findData' || operation === 'reviseData') {
    const followUp = !!view.findData && !view.findData.needs;
    return findDataPrivacyCopy(provider, {
      workspace,
      revision: operation === 'reviseData',
      followUp,
    });
  }
  const action =
    operation === 'suggest'
      ? 'This action sends the suggestion request'
      : 'Send routes your chart request';
  return workspace
    ? `${action} to ${provider} through this workspace’s server.`
    : `${action} directly to ${provider}.`;
}

/** Describes a single action, retaining its content list when a POST cannot be previewed. */
export function requestDisclosure(state: DisclosureState): RequestDisclosure {
  const { operation, view, preview } = state;
  const { connection } = view;
  const connected = connection.state === 'connected' ? connection : undefined;
  const provider = connected && PROVIDERS[connected.key.provider].label;
  const workspace = !!connected?.organization;
  const blocked = unavailable(state);
  const parts = [...(preview?.parts ?? [])];
  const latest = view.transcript?.entries.findLast((entry) => entry.role === 'assistant');
  if (operation === 'edit' && latest?.needs === 'rows' && !view.rowRestriction && !blocked) {
    parts.push({
      label: 'Share once',
      text: 'Share once and retry shares rows for that reply and its tool calls only. Later messages and chart text may contain values from the reply.',
    });
  }
  return {
    operation,
    provider,
    route: workspace ? 'workspace' : 'direct',
    summary: summary(state, provider ?? 'the provider you connect', workspace),
    parts,
    ...(blocked ? { blocked } : preview?.body === undefined ? {} : { body: preview.body }),
  };
}
