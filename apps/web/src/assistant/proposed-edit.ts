/** Checks the actual color change before commit and scopes consent to the reviewed chart. */
import { callRef } from '@openstudio/core/assistant/call-ref';
import { sameJson } from '@openstudio/core/document';
import { otherMarksChange } from '@openstudio/core/exact-color';
import { isAttachedCopy } from '@openstudio/core/geography/reference';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { highlightOf } from '@openstudio/core/refine/color-controls';
import { colorTargetNoun } from '@openstudio/core/refine/orientation';
import { chartOf } from '@openstudio/core/spec-kind';
import {
  type AssistantReply,
  applyAssistantCall,
  editRefusal,
} from '../editor/commands/run-operation';
import type { EditorState } from '../editor/state/state';
import type { Connection, SendContext } from './assistant-session';
import type { ReplySteps } from './reply-status';
import { targetProblem, targetRefusal } from './request-target';
import { sameConnection } from './row-grant';
import type { ReplyHost } from './session-host';

/** The paused edit as the conversation shows it. Nothing is applied until the author agrees. */
export interface ProposedEdit {
  replyId: string;
  label: string;
  effect: string;
}

/** A single pending tool call. Only the descriptive fields go into the conversation. */
interface PendingColor {
  proposal: ProposedEdit;
  call: OperationCall;
  reply: AssistantReply;
  project: WeakRef<StudioProject>;
  selection: EditorState['requestTarget'];
  connection: Connection;
}

/** The only words after the name that also agree to muting everything else. */
const MUTES_THE_REST =
  /^,? and (mute|dim|fade|gr[ae]y out) (the (others|rest)|(all )?the other (bars|columns|lines|areas|points|dots|slices|series|marks))$/;

/** Whether the author asked for this one highlight, with nothing left to interpret. */
function explicitHighlight(author: string, names: readonly string[]) {
  if (names.length !== 1 || !names[0].trim()) return false;
  const words = author
    .trim()
    .toLowerCase()
    .replace(/[.!]$/, '')
    .replace(/^please\s+/, '');
  const target = `highlight ${names[0].toLowerCase()}`;
  if (!words.startsWith(target)) return false;
  return !words.slice(target.length) || MUTES_THE_REST.test(words.slice(target.length));
}

/** Returns the additional effect of a validated operation, if it needs the author's approval. */
export function colorEffect(
  author: string,
  call: OperationCall,
  before: StudioProject,
  after: StudioProject,
): string | undefined {
  const highlight = call.name === 'colors.setHighlight';
  const highlightColor = call.name === 'colors.setHighlightColor';
  if (
    !highlight &&
    !highlightColor &&
    call.name !== 'colors.setSeriesColor' &&
    call.name !== 'document.replaceSpec'
  )
    return;
  const chart = chartOf(before.spec);
  const edited = chartOf(after.spec);
  if (!chart || !edited) return 'Other colors may change in light or dark mode.';

  const ref = callRef(call, after);
  const names =
    highlight || highlightColor
      ? highlightOf(edited)
      : call.name === 'colors.setSeriesColor' && ref?.kind === 'series'
        ? [ref.name]
        : [];
  if (!otherMarksChange(chart, edited, names)) return;
  if (highlight && explicitHighlight(author, names)) return;
  if (!highlight || !names.length) return 'Other colors may change in light or dark mode.';
  const noun = colorTargetNoun(chart);
  return `This will mute the other ${noun === 'series' ? noun : `${noun}s`}.`;
}

/** Why this review can no longer authorize a write to the open chart. */
function staleProposal(pending: PendingColor, editor: EditorState, connection: Connection) {
  if (!sameConnection(pending.connection, connection))
    return 'The connection changed. Ask for the color change again.';
  const reviewed = pending.project.deref();
  if (
    !reviewed ||
    (reviewed !== editor.history.present && !isAttachedCopy(reviewed, editor.history.present))
  )
    return 'The chart changed. Ask for the color change again.';
  if (!sameJson(pending.selection, editor.requestTarget))
    return 'The selection changed. Ask for the color change again.';
}

/** Runs a call through the editor and records only the step that actually landed. */
export function runReplyEdit(
  host: ReplyHost,
  steps: ReplySteps,
  reply: AssistantReply,
  call: OperationCall,
  review?: Parameters<typeof applyAssistantCall>[3],
) {
  const commands = host.deps.commands;
  const before = commands.getState().history;
  const outcome = applyAssistantCall(commands, call, reply, review);
  const after = commands.getState().history;
  if (after !== before)
    steps.record(
      reply.id,
      after,
      reply.recorded && before.group !== undefined && before.group === after.group,
    );
  return outcome;
}

/** Holds one decision in memory after the provider turn has finished. */
export class ColorReviews {
  private pending?: PendingColor;

  get proposal() {
    return this.pending?.proposal;
  }

  clear() {
    this.pending = undefined;
  }

  check(host: ReplyHost, reply: AssistantReply, author: string, call: OperationCall) {
    const editor = host.deps.commands.getState();
    const before = editor.history.present;
    return (after: StudioProject, label: string) => {
      const effect = colorEffect(author, call, before, after);
      if (!effect) return;
      this.pending = {
        reply,
        call,
        project: new WeakRef(before),
        selection: editor.requestTarget,
        connection: host.state.connection,
        proposal: { replyId: reply.id, label, effect },
      };
      return 'The proposed color change was not applied.';
    };
  }

  resolve(host: ReplyHost, steps: ReplySteps, approve: boolean, context?: SendContext) {
    const pending = this.pending;
    if (!pending || host.state.disposed || host.state.running) return;
    this.clear();
    const { call, reply } = pending;
    const editor = host.deps.commands.getState();
    if (!approve)
      return { message: reply.recorded ? 'Color change canceled.' : 'Canceled. Nothing changed.' };
    const problem =
      editRefusal(host.deps.commands, [call])?.message ??
      staleProposal(pending, editor, host.state.connection) ??
      targetProblem(context, editor.history.present) ??
      targetRefusal(call, context);
    if (problem) return { message: problem };
    if (!host.replyTarget())
      return { message: 'The connection changed. Ask for the color change again.' };
    const outcome = runReplyEdit(host, steps, reply, call, (after, label) => {
      const effect = colorEffect('', call, editor.history.present, after);
      if (label !== pending.proposal.label || effect !== pending.proposal.effect)
        return 'The color change is different now. Ask for the color change again.';
    });
    if (!outcome.ok) return { message: outcome.message };
    const group = host.deps.commands.getState().history.group;
    if (group) host.deps.commands.dispatch({ type: 'editGroupClosed', group });
    return {
      change: {
        operation: call.name,
        label: outcome.label,
        ...(outcome.ref && { ref: outcome.ref }),
      },
    };
  }
}
