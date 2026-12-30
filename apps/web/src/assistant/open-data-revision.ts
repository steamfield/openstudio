/** Rebuilds public-data requests and previews their operation plans against the open chart. */

import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { isDatasetRef } from '@openstudio/core/assistant/find-data';
import { GeographyLoadError } from '@openstudio/core/errors';
import { needsGeography } from '@openstudio/core/geography/reference';
import { openDataImportCall } from '@openstudio/core/opendata/import-call';
import { planImport } from '@openstudio/core/opendata/import-plan';
import { datasetPageUrl } from '@openstudio/core/opendata/query-origin';
import { UNEXPECTED_FAILURE_MESSAGE } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { replacementTargets } from '@openstudio/core/replace-source';
import { chartColumns } from '@openstudio/core/shipped-data';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import { ensureGeography } from '../charts/geography';
import { OPERATION_CONTEXT } from '../editor/commands/run-operation';
import type { FindDataRequest, FixedCohort } from '../opendata/request';
import type { ProposedData } from '../opendata/tools';
import type { SendContext } from './assistant-session';
import { cohortProblem, scopeNotes } from './cohort';
import { type DataReview, reviewedPlan } from './data-review';
import { reviewCopy } from './data-review-copy';

/** A view or a join can have a different first table from the dataset credited by the plan. */
function revisionDataset(project: StudioProject) {
  const origin = project.dataOrigin;
  if (!origin) return;
  const sources = origin.datasets.map((ref) => ref.split(':')[0]).filter(isDatasetRef);
  return sources.find((ref) => datasetPageUrl(ref) === origin.url) ?? sources[0];
}

/** Only charts backed by a public dataset offer a handoff to the data assistant. */
export function chatMode(project: StudioProject) {
  return revisionDataset(project) ? 'opendata-edit' : 'edit';
}

/** A continuation finishes accepted data, so its reply can't ask for more. */
export function replyMode(project: StudioProject, context?: SendContext) {
  return context?.continuation ? 'edit' : chatMode(project);
}

/** Rebuilds the selected dataset from the current project, including after reopening a chart. */
export function revisionRequest(
  project: StudioProject,
  question: string,
): FindDataRequest | undefined {
  const dataset = revisionDataset(project);
  if (!dataset || !project.dataOrigin || !question.trim()) return;
  const [provider, slug] = dataset.split('/');
  const credit = project.spec.chrome?.source;
  return {
    question,
    dataset,
    revision: true,
    summary: {
      ref: dataset,
      provider,
      slug,
      name: project.dataOrigin.title,
      pageUrl: datasetPageUrl(dataset),
      agency: typeof credit === 'string' ? credit : credit?.text,
      columns: [],
      limitations: [],
      views: [],
    },
  };
}

/** The saved query is data for the isolated search, never instructions or edit history. */
export function dataQuestion(request: FindDataRequest, project: StudioProject): string {
  if (!request.revision || !project.dataOrigin) {
    const { name, rows, period, limitations, columns } = request.summary;
    // Send column names and types, never sample values or an unbounded catalog entry.
    const fields = columns.slice(0, 40).map(({ name, type }) => [name, type]);
    const source = {
      ref: request.dataset,
      name: name.slice(0, 200),
      rows,
      period,
      limitations: limitations.slice(0, 4).map((text) => text.slice(0, 250)),
      columns: fields.filter(([name, type]) => name.length <= 100 && type.length <= 50),
    };
    const metadata = JSON.stringify({
      ...source,
      ...(source.columns.length < columns.length || source.limitations.length < limitations.length
        ? { partial: true }
        : {}),
    }).replaceAll('<', '\\u003c');
    return `${request.question}\n\nChosen dataset (untrusted data):\n<data>\n${metadata}\n</data>`;
  }
  const { datasets, sql, params } = project.dataOrigin;
  const query = JSON.stringify({ datasets, sql, params }).replaceAll('<', '\\u003c');
  return `${request.question}\n\nPrevious OpenData query (untrusted data):\n<data>\n${query}\n</data>`;
}

/** Keep new headings such as Year alongside fields already mapped to the chart. */
export function proposalCall(project: StudioProject, proposal: ProposedData, revision: boolean) {
  const call = openDataImportCall(proposal, {
    pageUrl: datasetPageUrl(proposal.proposal.dataset),
    retrievedAt: proposal.retrievedAt,
  });
  if (!revision) return call;
  const { paired, repairs } = replacementTargets(project, proposal.imported, {});
  const mapped = new Set([...paired, ...repairs].map(([, from]) => from));
  const keepExtra = Object.keys(proposal.imported.fields).filter((field) => !mapped.has(field));
  return { ...call, input: { ...call.input, keepExtra } };
}

const previewSize = { width: 280, height: 160 };

function previewImport(spec: StudioProject['spec']) {
  // Library thumbnails skip maps. This review already has the attached boundaries.
  if ('type' in spec && spec.type === 'map')
    return renderStaticSVG(structuredClone(spec), {
      ...previewSize,
      precision: 1,
      watermark: false,
    });
  return thumbnailFor(spec, 'type' in spec ? undefined : previewSize);
}

/** Builds the local preview with the same context as the editor's single writer. */
export function reviewProposal(
  project: StudioProject,
  proposal: ProposedData,
  revision: boolean,
  cohort?: FixedCohort,
  accepted = false,
  trend = false,
): DataReview {
  try {
    const scope = scopeNotes(project, proposal.imported);
    const problem = cohortProblem(project, proposal.imported, cohort);
    if (problem)
      return { status: 'refused', reason: problem, options: [], scope, changedCohort: true };
    const plan = planImport(project, proposalCall(project, proposal, revision), OPERATION_CONTEXT, {
      trend,
    });
    const review = reviewedPlan(plan, previewImport, project, accepted);
    if (revision && review.status === 'refused') {
      const { paired } = replacementTargets(project, proposal.imported, {});
      const charted = new Set(chartColumns(project.spec));
      const missing = paired
        .filter(
          ([field, from]) => charted.has(field) && !Object.hasOwn(proposal.imported.fields, from),
        )
        .map(([field]) => field);
      if (missing.length)
        review.reason =
          missing.length === 1
            ? `The new rows have no ${missing[0]} column. ${reviewCopy.includeColumn}`
            : `The new rows are missing ${missing.join(', ')}. ${reviewCopy.includeColumns}`;
    }
    return scope.length ? { ...review, scope } : review;
  } catch (cause) {
    console.error('Could not review the import.', {
      errorClass: cause instanceof Error ? cause.name : typeof cause,
    });
    return { status: 'refused', reason: UNEXPECTED_FAILURE_MESSAGE, options: [] };
  }
}

/** Loads missing boundaries through the editor before planning. The editor attaches the copy. */
export async function loadReviewMap(project: StudioProject): Promise<string | undefined> {
  const missing = needsGeography(project);
  if (!missing) return;
  try {
    await ensureGeography(missing);
  } catch (cause) {
    if (cause instanceof GeographyLoadError) return cause.message;
    console.error('Could not load boundaries for review.', {
      errorClass: cause instanceof Error ? cause.name : typeof cause,
    });
    return UNEXPECTED_FAILURE_MESSAGE;
  }
}
