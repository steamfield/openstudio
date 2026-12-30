/** Dry-runs the ways to import an OpenData result into a chart, without changing it. */
import { checkAnnual } from '../annual-continuity';
import { deriveChartType } from '../chart-type';
import { readAssignment } from '../chart-types/assign';
import { sameJson } from '../document';
import { attachedGeographyOf, mapDataOf } from '../geography/map-data';
import { regionKeyMatch } from '../geography/predicates';
import { needsGeography } from '../geography/reference';
import { applyOperation, UNEXPECTED_FAILURE_MESSAGE } from '../operations/apply';
import type { ImportOpenDataInput } from '../operations/import-open-data';
import { notLoaded } from '../operations/map-input';
import type { TypedOperationCall } from '../operations/registry';
import { repeatsCause } from '../operations/repeat-fixes';
import { SocialLossError, socialResets } from '../operations/social-guard';
import { readResetInput } from '../operations/social-layout-input';
import type { OperationContext } from '../operations/types';
import { preparationProblem } from '../preparation';
import type { StudioProject } from '../project';
import { importConsequences } from './import-consequences';
import { importLine } from './import-line';

/** How the chart ends up: as it is, converted to a line, or converted to a table. */
export type ImportRoute = 'direct' | 'line' | 'table';

/** One working way to import. `calls` are what acceptance commits as a single undo step. */
export interface ImportOption {
  route: ImportRoute;
  calls: TypedOperationCall[];
  project: StudioProject;
  /** Every notice the calls gave, in order. */
  notices: string[];
  /** What the author keeps, one sentence each. */
  keeps: string[];
  /** What changes or is lost, one sentence each, such as `Removes the note “Highest”`. */
  changes: string[];
  /** Whether `changes` includes a removal, so acceptance needs explicit approval. */
  removes: boolean;
}

/** The working options, best first, and why a direct import was refused when it was. */
export interface ImportPlan {
  options: ImportOption[];
  /** The operation's own sentence for the current chart. Absent when `direct` works. */
  refusal?: string;
}

/** The import call a proposal makes, as `openDataImportCall` or a revision builds it. */
export interface ImportCall {
  name: 'data.importOpenData';
  input: ImportOpenDataInput;
}

type Preview = Pick<ImportOption, 'calls' | 'project' | 'notices'>;
type Attempt = Preview | { refusal: string };

function mapNotice(project: StudioProject) {
  if (!regionKeyMatch(project) || preparationProblem(project)) return;
  const geography = attachedGeographyOf(project);
  if (!geography) return 'Check matches in Refine once the boundaries load.';
  const duplicate = mapDataOf(project, geography).issues.find(
    (issue) => issue.code === 'duplicate-region' || issue.code === 'several-rows-per-place',
  );
  if (duplicate) return `${duplicate.message} Review Match in Refine.`;
}

/** Rehearse resets in the same order acceptance will commit them. */
function preview(
  project: StudioProject,
  calls: TypedOperationCall[],
  context: OperationContext,
): Attempt {
  const notices: string[] = [];
  let next = project;
  for (const call of calls) {
    const applied = applyOperation(next, call, context);
    if (!applied.ok) {
      if (applied.reason === 'unexpected') throw applied.cause;
      if (applied.cause instanceof SocialLossError) {
        const resets = socialResets(applied.cause.losses)
          .map(({ input }) => ({ name: 'social.reset', input: readResetInput(input) }) as const)
          .filter(
            (reset) =>
              !calls.some(
                (planned) =>
                  planned.name === 'social.reset' && sameJson(planned.input, reset.input),
              ),
          );
        if (!resets.length) return { refusal: applied.message };
        return preview(project, [...resets, ...calls], context);
      }
      // The operation's suggested summaries can misrepresent medians across years.
      const repeated = repeatsCause(applied.cause);
      if (!repeated) return { refusal: applied.message };
      return {
        refusal:
          repeated.count === 1 ? '1 category repeats.' : `${repeated.count} categories repeat.`,
      };
    }
    next = applied.project;
    if (applied.notice) notices.push(applied.notice);
    if (call.name === 'data.importOpenData') {
      const warning = mapNotice(next);
      if (warning) notices.push(warning);
    }
  }
  return { project: next, calls, notices };
}

function option(before: StudioProject, route: ImportRoute, preview: Preview): ImportOption {
  return { route, ...preview, ...importConsequences(before, preview.project) };
}

function alternatives(
  project: StudioProject,
  call: ImportCall,
  context: OperationContext,
  plan: ImportPlan,
) {
  const table = preview(
    project,
    [{ name: 'chartType.choose', input: { type: 'table' } }, call],
    context,
  );
  if ('refusal' in table) return;
  const { assignment, notices } = importLine(table.project);
  const direct = plan.options[0];
  if (!assignment) {
    (direct ?? table).notices.push(...notices);
  } else if (
    direct &&
    deriveChartType(direct.project.spec) === 'line' &&
    sameJson(readAssignment(direct.project.spec), assignment)
  ) {
    direct.notices.push(...notices, ...checkAnnual(direct.project.spec).gaps);
  } else {
    const line = preview(
      table.project,
      [{ name: 'chartType.choose', input: { type: 'line', assignment } }],
      context,
    );
    if (!('refusal' in line)) {
      const gaps = checkAnnual(line.project.spec).gaps;
      plan.options.push(
        option(project, 'line', {
          project: line.project,
          calls: [...table.calls, ...line.calls],
          notices: [...table.notices, ...line.notices, ...notices, ...gaps],
        }),
      );
    }
  }
  if (!direct) plan.options.push(option(project, 'table', table));
}

/**
 * Tries a direct import, then a line, then a table, through the operations acceptance will use.
 *
 * @param options.trend - The author asked for change over time, so a line is tried even when the
 * direct import works.
 * @throws Never. An import nothing can take gives no options and a refusal.
 */
export function planImport(
  project: StudioProject,
  call: ImportCall,
  context: OperationContext,
  options?: { trend?: boolean },
): ImportPlan {
  try {
    const missing = needsGeography(project);
    if (missing) return { options: [], refusal: notLoaded(missing) };
    const direct = preview(project, [call], context);
    const plan: ImportPlan =
      'refusal' in direct
        ? { options: [], refusal: direct.refusal }
        : { options: [option(project, 'direct', direct)] };
    if (plan.refusal || options?.trend) alternatives(project, call, context, plan);
    return plan;
  } catch (cause) {
    console.error(cause instanceof Error ? cause.constructor.name : typeof cause);
    return { options: [], refusal: UNEXPECTED_FAILURE_MESSAGE };
  }
}
