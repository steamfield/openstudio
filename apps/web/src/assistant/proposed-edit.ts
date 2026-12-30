/** Checks the actual color change before commit and scopes consent to the reviewed chart. */
import type { ApplyOutcome, ReplyOptions } from '@openstudio/assistant/loop';
import { callRef } from '@openstudio/core/assistant/call-ref';
import { otherMarksChange } from '@openstudio/core/exact-color';
import { isAttachedCopy } from '@openstudio/core/geography/reference';
import { applyOperation } from '@openstudio/core/operations/apply';
import { normalizedHex } from '@openstudio/core/operations/refine-color-input';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { colorModeOf, highlightOf } from '@openstudio/core/refine/color-controls';
import { colorTargetNoun } from '@openstudio/core/refine/orientation';
import { chartOf } from '@openstudio/core/spec-kind';
import { parseColor } from 'react-aria-components';
import {
  type AssistantReply,
  applyAssistantCall,
  applyWithBoundaries,
  editRefusal,
  OPERATION_CONTEXT,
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
  effect?: string;
  notice?: string;
  following: readonly string[];
  stale?: string;
}

/** A single pending tool call. Only the descriptive fields go into the conversation. */
interface PendingColor {
  proposal: ProposedEdit;
  following: ReviewedCall[];
  author: string;
  call: OperationCall;
  reply: AssistantReply;
  /** The edit group of the reply's earlier step, which an approved change joins. */
  group?: string;
  decision: PromiseWithResolvers<boolean>;
  project: WeakRef<StudioProject>;
  connection: Connection;
}

function matchesColor(word: string, input: unknown) {
  if (!isPlainObject(input) || typeof input.color !== 'string') return false;
  const hex = normalizedHex(input.color);
  if (!hex) return false;
  if (word.startsWith('#')) return normalizedHex(word) === hex;
  // React Aria names the actual hue, including shades such as "light orange".
  return parseColor(hex).getColorName('en-US').toLowerCase().split(' ').at(-1) === word;
}

/** A separate clause may name the other edits, but exclusions always require review. */
function explicitHighlight(author: string, names: readonly string[], input: unknown) {
  if (names.length !== 1 || !names[0].trim()) return false;
  const words = author
    .trim()
    .toLowerCase()
    .replace(/^please\s+/, '');
  if (/\?|\b(not|never|no|without|except|leave|keep|preserve|avoid|only|don['’]t)\b/.test(words))
    return false;
  const clauses = words.split(/\s*(?:[,;.!]|\band\b)\s*/).filter(Boolean);
  const target = `highlight ${names[0].toLowerCase()}`;
  const highlight = clauses.find((part) => part.startsWith(target));
  if (!highlight) return false;
  const color = highlight.slice(target.length);
  if (color && (!color.startsWith(' in ') || !matchesColor(color.slice(4), input))) return false;
  const mute = clauses.find((part) => /^(mute|dim|fade|gr[ae]y out) /.test(part));
  if (!mute) return clauses.length === 1 || Boolean(color);
  return /^(mute|dim|fade|gr[ae]y out) (the (others|rest)|(all )?the other (bars|columns|lines|areas|points|dots|slices|series|marks))$/.test(
    mute,
  );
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
    call.name !== 'colors.setField' &&
    call.name !== 'colors.setSeriesColor' &&
    call.name !== 'document.replaceSpec'
  )
    return;
  const chart = chartOf(before.spec);
  const edited = chartOf(after.spec);
  if (!chart || !edited) return 'Other colors may change in light or dark mode.';
  const removesScale =
    (highlight || call.name === 'colors.setField' || call.name === 'colors.setSeriesColor') &&
    colorModeOf(chart) === 'value' &&
    colorModeOf(edited) !== 'value';
  if (removesScale && !highlight) return 'This will remove the value colors.';
  if (call.name === 'colors.setField') return;

  const ref = callRef(call, after);
  const names =
    highlight || highlightColor
      ? highlightOf(edited)
      : call.name === 'colors.setSeriesColor' && ref?.kind === 'series'
        ? [ref.name]
        : [];
  if (!removesScale) {
    if (!otherMarksChange(chart, edited, names)) return;
    if (highlight && explicitHighlight(author, names, call.input)) return;
  }
  if (!highlight || !names.length) return 'Other colors may change in light or dark mode.';
  const noun = colorTargetNoun(chart);
  const effect = removesScale ? 'remove the value colors and mute' : 'mute';
  return `This will ${effect} the other ${noun === 'series' ? noun : `${noun}s`}.`;
}

/** Why this review can no longer authorize a write to the open chart. */
function staleProposal(pending: PendingColor, editor: EditorState, connection: Connection) {
  const again = pending.proposal.effect
    ? 'Ask for the color change again.'
    : 'Ask for the edit again.';
  if (!sameConnection(pending.connection, connection)) return `The connection changed. ${again}`;
  const reviewed = pending.project.deref();
  if (
    !reviewed ||
    (reviewed !== editor.history.present && !isAttachedCopy(reviewed, editor.history.present))
  )
    return `The chart changed. ${again}`;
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

interface ReviewedCall {
  call: OperationCall;
  label: string;
  notice?: string;
}

/** Each additional color risk gets its own decision, as does a later model round. */
function followingEdits(
  project: StudioProject,
  next: Parameters<ReplyOptions['apply']>[1],
  allowed: (call: OperationCall) => boolean,
  author: string,
) {
  const edits: ReviewedCall[] = [];
  while (next) {
    const call = next(edits.length, project);
    if (!call || !allowed(call)) break;
    const result = applyWithBoundaries(project, () =>
      applyOperation(project, call, OPERATION_CONTEXT),
    );
    if (!result.ok || colorEffect(author, call, project, result.project)) break;
    edits.push({ call, label: result.label, notice: result.notice });
    project = result.project;
  }
  return edits;
}

/** Pauses a reply for consent and checks each subsequent operation against the preview. */
export class ColorReviews {
  private pending?: PendingColor;
  private approved?: { replyId: string; edits: ReviewedCall[] };

  get replyId() {
    return this.pending?.reply.id;
  }

  /** Keep the snapshot stable until the reason for withholding Apply changes. */
  read(editor: EditorState, connection: Connection) {
    const pending = this.pending;
    if (!pending) return;
    const stale = staleProposal(pending, editor, connection);
    if (stale !== pending.proposal.stale) pending.proposal = { ...pending.proposal, stale };
    return pending.proposal;
  }

  clear() {
    this.approved = undefined;
    const pending = this.pending;
    this.pending = undefined;
    pending?.decision.resolve(false);
  }

  check(
    host: ReplyHost,
    reply: AssistantReply,
    author: string,
    call: OperationCall,
    next: Parameters<ReplyOptions['apply']>[1],
    allowed: (call: OperationCall) => boolean,
  ) {
    const editor = host.deps.commands.getState();
    const before = editor.history.present;
    return (after: StudioProject, label: string, notice?: string) => {
      const effect = colorEffect(author, call, before, after);
      if (this.approved?.replyId === reply.id) {
        const reviewed = this.approved.edits.shift();
        if (
          !effect &&
          reviewed?.call.name === call.name &&
          reviewed.call.input === call.input &&
          reviewed.label === label &&
          reviewed.notice === notice
        )
          return;
      } else if (!effect) return;
      const following = followingEdits(after, next, allowed, author);
      const group = reply.recorded ? editor.history.group : undefined;
      this.pending = {
        group,
        decision: Promise.withResolvers<boolean>(),
        reply,
        call,
        project: new WeakRef(before),
        connection: host.state.connection,
        author,
        following,
        proposal: {
          replyId: reply.id,
          label,
          effect,
          notice,
          following: following.map((edit) =>
            edit.notice ? `${edit.label}. ${edit.notice}` : edit.label,
          ),
        },
      };
      return 'The proposed edit was not applied.';
    };
  }

  async wait(host: ReplyHost, signal: AbortSignal) {
    const pending = this.pending;
    if (!pending || signal.aborted) {
      this.clear();
      return false;
    }
    const stop = () => this.clear();
    signal.addEventListener('abort', stop);
    try {
      host.notify();
      return await pending.decision.promise;
    } finally {
      signal.removeEventListener('abort', stop);
    }
  }

  resolve(approve: boolean) {
    this.pending?.decision.resolve(approve);
  }

  apply(host: ReplyHost, steps: ReplySteps, approve: boolean, context?: SendContext): ApplyOutcome {
    const pending = this.pending;
    this.pending = undefined;
    if (!pending || host.state.disposed) return { ok: false, message: 'Stopped.' };
    const decline = (message: string) =>
      ({ ok: false, end: true, cause: 'review', message }) as const;
    const { call, reply } = pending;
    const editor = host.deps.commands.getState();
    if (!approve) {
      const skipped = `Skipped “${pending.proposal.label}” and the rest of the request.`;
      return decline(reply.recorded ? skipped : `${skipped} Nothing changed.`);
    }
    const problem =
      editRefusal(host.deps.commands, [call])?.message ??
      staleProposal(pending, editor, host.state.connection) ??
      targetProblem(context, editor.history.present) ??
      targetRefusal(call, context);
    if (problem) return decline(problem);
    if (!host.replyTarget(reply.id))
      return decline('The connection changed. Ask for the edit again.');
    // Undo and Redo close the group. The reviewed chart is open, so the newest step is this reply's.
    if (pending.group && !editor.history.group)
      host.deps.commands.dispatch({ type: 'editGroupReopened', group: pending.group });
    const outcome = runReplyEdit(host, steps, reply, call, (after, label, notice) => {
      const effect = colorEffect(pending.author, call, editor.history.present, after);
      if (
        label !== pending.proposal.label ||
        effect !== pending.proposal.effect ||
        notice !== pending.proposal.notice
      )
        return 'The edit is different now. Ask for it again.';
    });
    if (outcome.ok) this.approved = { replyId: reply.id, edits: pending.following };
    return outcome.ok ? outcome : decline(outcome.message);
  }
}
