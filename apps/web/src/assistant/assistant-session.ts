/** The assistant session for one open chart: connection, replies against the editor, and the stored record. */

import type { ModelInfo, ProviderId } from '@openstudio/assistant/model-client';
import type { SuggestInput } from '@openstudio/core/assistant/suggest';
import type { Transcript } from '@openstudio/core/assistant/transcript';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import type { CommandDeps } from '../editor/commands/commands';
import type { KeyLine } from './keys/vault';

/** Whether the panel can send, and with which key and model. */
export type Connection =
  | { state: 'none' }
  | { state: 'checking'; provider: ProviderId }
  | { state: 'connected'; key: KeyLine; models: ModelInfo[]; model: string };

/** The next request as "See what is sent" shows it, with the key removed. */
export interface SentPreview {
  parts: { label: string; text: string }[];
  body: string;
}

/** Everything the panel renders. */
export interface AssistantView {
  connection: Connection;
  connectError?: string;
  transcript: Transcript;
  running: boolean;
  sendRows: boolean;
  undoReplyId?: string;
  suggestions?: { replyId: string; field: SuggestInput['field']; options: string[] };
  costUsd?: number;
  readOnly: boolean;
}

/** What the setup card submits. */
export interface ConnectInput {
  provider: ProviderId;
  key?: string;
  baseUrl?: string;
  model?: string;
  remember: boolean;
}

/** What a request is about, beyond its text. */
export interface SendContext {
  selected?: string;
  checks?: readonly string[];
}

/** The session's commands, used by the panel through `useAssistant`. */
export interface AssistantSession {
  view(): AssistantView;
  subscribe(listener: () => void): () => void;
  restore(): Promise<void>;
  connect(input: ConnectInput): Promise<void>;
  forget(): Promise<void>;
  chooseModel(id: string): void;
  setSendRows(on: boolean): void;
  send(request: string, context?: SendContext): void;
  stop(): void;
  undo(replyId: string): boolean;
  applySuggestion(option: string): void;
  preview(request: string, context?: SendContext): SentPreview;
  dispose(): void;
}

/** What a session needs from the editor. */
export interface SessionDeps {
  commands: CommandDeps;
  record: AssistantRecord | null;
  saveRecord(record: AssistantRecord): void;
  hostname: string;
}

/** Creates the session for one open chart. Lane 4/a implements it. */
export function createAssistantSession(_deps: SessionDeps): AssistantSession {
  throw new Error('createAssistantSession is not implemented yet.');
}
