/** Defines the shared state and coordinator actions available to session controllers. */
import type { ModelClient, ProviderId } from '@openstudio/assistant/model-client';
import type { Transcript } from '@openstudio/core/assistant/transcript';
import type { AcceptedPublicSource } from '@openstudio/core/opendata/accepted-source';
import type { StudioProject } from '@openstudio/core/project';
import type { AssistantContinuation, AssistantRecord } from '@openstudio/library/assistant-record';
import type { FindDataRequest, FixedCohort } from '../opendata/request';
import type { Connection, OrganizationView, SessionDeps } from './assistant-session';
import type { Activity, observeReply } from './reply-activity';
import type { SessionUsage } from './session-usage';

/** A chart reply's request for different rows, with what the author sent to ask for them. */
export interface DataRevision {
  /** The model's wording, which the search receives. */
  question: string;
  brief: string[];
  cohort?: FixedCohort;
  trend?: true;
}

/** The coordinator's shared state, persistence boundary and cross-controller actions. */
export interface SessionHost {
  state: {
    organization: OrganizationView | undefined;
    connection: Connection;
    transcript: Transcript;
    /** The OpenData source this member accepted for the chart. */
    acceptedPublicSource: AcceptedPublicSource | undefined;
    continuation: AssistantContinuation | undefined;
    requestMode: AssistantRecord['requestMode'];
    running: boolean;
    usage: SessionUsage | undefined;
    activity: Activity | undefined;
    activeClient: ModelClient | null;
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
  effectiveRows(grant?: boolean): boolean;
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
  memberLeft(): void;
  proposalImported(before: StudioProject, brief: string[], columns: number): void;
  completeContinuation(replyId: string): void;
  replyFinished(replyId: string, recordVersion: number, revision?: DataRevision): void;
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
    | 'completeContinuation'
    | 'replyFinished'
  > {
  state: Pick<
    SessionHost['state'],
    | 'acceptedPublicSource'
    | 'activeAbort'
    | 'activeReplyId'
    | 'checkInterruption'
    | 'continuation'
    | 'requestMode'
    | 'connection'
    | 'conversation'
    | 'disposed'
    | 'activeClient'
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
    | 'memberLeft'
    | 'sourceAccepted'
  > {
  state: Pick<
    SessionHost['state'],
    | 'activeAbort'
    | 'activeClient'
    | 'checkInterruption'
    | 'connection'
    | 'disposed'
    | 'transcript'
    | 'findingEpoch'
    | 'openingRequest'
    | 'organization'
    | 'running'
  >;
  deps: Pick<SessionDeps, 'commands' | 'hostname'>;
}
