/** Defines the shared state and coordinator actions available to session controllers. */
import type { ModelClient, NativeMessage, ProviderId } from '@openstudio/assistant/model-client';
import type { Transcript } from '@openstudio/core/assistant/transcript';
import type { AcceptedPublicSource } from '@openstudio/core/opendata/accepted-source';
import type { StudioProject } from '@openstudio/core/project';
import type { FindDataRequest } from '../opendata/request';
import type { Connection, OrganizationView, SessionDeps } from './assistant-session';
import type { Activity, observeReply } from './reply-activity';
import type { SessionUsage } from './session-usage';

/** The coordinator's shared state, persistence boundary and cross-controller actions. */
export interface SessionHost {
  state: {
    organization: OrganizationView | undefined;
    connection: Connection;
    transcript: Transcript;
    sendRows: boolean;
    /** The chart's saved image and SVG sharing switch, before workspace and access checks. */
    sendImages: boolean;
    /** The OpenData source this member accepted for the chart. */
    acceptedPublicSource: AcceptedPublicSource | undefined;
    running: boolean;
    usage: SessionUsage | undefined;
    activity: Activity | undefined;
    activeClient: ModelClient | null;
    nativeMessages: NativeMessage[];
    activeAbort: AbortController | null;
    activeReplyId: string | null;
    connectAbort: AbortController | null;
    connectEpoch: number;
    conversation: number;
    conversationModel: { provider: ProviderId; model: string } | null;
    recordVersion: number;
    disposed: boolean;
    findingEpoch: number;
    openingRequest: FindDataRequest | null;
    checkInterruption: (() => boolean) | null;
  };
  deps: SessionDeps;
  readonly noneConnection: Connection;
  notify(): void;
  observe(
    controller: AbortController,
    deliver: Parameters<typeof observeReply>[2],
    settled?: Parameters<typeof observeReply>[3],
  ): ReturnType<typeof observeReply>;
  persistRecord(): void;
  stop(): void;
  nextConnectAttempt(): { epoch: number; signal: AbortSignal };
  resetConversationForSwitch(provider: ProviderId, model: string, withDivider: boolean): void;
  disconnected(): void;
  effectiveRows(requested?: boolean): boolean;
  rowRestriction(): string | undefined;
  /** Whether this member accepted the chart's current query and rows. */
  sourceAccepted(): boolean;
  /**
   * Whether a rendered image or SVG may be sent now: the chart's switch is on, the workspace
   * allows rows, this tab can edit and the session is live. Check it before and after a render.
   */
  effectiveImages(): boolean;
  replyTarget(): { client: ModelClient; model: string; project: StudioProject } | undefined;
  refreshUsage(): Promise<void>;
  discardRejectedKey(provider: ProviderId): Promise<void>;
  resumeFindData(): void;
  startRequestedFindData(): void;
  proposalImported(): void;
  replyFinished(replyId: string, recordVersion: number, dataQuestion?: string): void;
}

/** The shared state and coordinator actions used by the connection controller. */
export interface ConnectionHost
  extends Pick<
    SessionHost,
    | 'notify'
    | 'stop'
    | 'resetConversationForSwitch'
    | 'disconnected'
    | 'noneConnection'
    | 'resumeFindData'
    | 'nextConnectAttempt'
  > {
  state: Pick<
    SessionHost['state'],
    | 'activeClient'
    | 'connectAbort'
    | 'connectEpoch'
    | 'connection'
    | 'conversationModel'
    | 'disposed'
    | 'organization'
    | 'transcript'
  >;
  deps: Pick<SessionDeps, 'organization' | 'hostname'>;
}

/** The shared state and coordinator actions used by the reply controller. */
export interface ReplyHost
  extends Pick<
    SessionHost,
    | 'notify'
    | 'observe'
    | 'persistRecord'
    | 'effectiveRows'
    | 'rowRestriction'
    | 'sourceAccepted'
    | 'effectiveImages'
    | 'replyTarget'
    | 'discardRejectedKey'
    | 'replyFinished'
  > {
  state: Pick<
    SessionHost['state'],
    | 'acceptedPublicSource'
    | 'activeAbort'
    | 'activeReplyId'
    | 'checkInterruption'
    | 'connection'
    | 'conversation'
    | 'disposed'
    | 'nativeMessages'
    | 'recordVersion'
    | 'running'
    | 'transcript'
  >;
  deps: Pick<SessionDeps, 'commands' | 'imageRender'>;
}

/** The shared state and coordinator actions used by the candidates controller. */
export interface CandidatesHost
  extends Pick<
    SessionHost,
    | 'notify'
    | 'observe'
    | 'stop'
    | 'effectiveRows'
    | 'rowRestriction'
    | 'sourceAccepted'
    | 'replyTarget'
    | 'refreshUsage'
    | 'discardRejectedKey'
    | 'startRequestedFindData'
  > {
  state: Pick<
    SessionHost['state'],
    | 'acceptedPublicSource'
    | 'activeAbort'
    | 'checkInterruption'
    | 'connection'
    | 'conversation'
    | 'disposed'
    | 'recordVersion'
    | 'running'
  >;
  deps: Pick<SessionDeps, 'commands'>;
}

/** The shared state and coordinator actions used by the find-data controller. */
export interface FindDataHost
  extends Pick<
    SessionHost,
    | 'notify'
    | 'observe'
    | 'refreshUsage'
    | 'discardRejectedKey'
    | 'startRequestedFindData'
    | 'proposalImported'
  > {
  state: Pick<
    SessionHost['state'],
    | 'activeAbort'
    | 'activeClient'
    | 'checkInterruption'
    | 'connection'
    | 'disposed'
    | 'findingEpoch'
    | 'openingRequest'
    | 'organization'
    | 'running'
  >;
  deps: Pick<SessionDeps, 'commands' | 'hostname'>;
}
