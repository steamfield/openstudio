/** Reconstructs the source of an accepted plan without saving discovery responses or credentials. */
import { isDatasetRef } from '@openstudio/core/assistant/find-data';
import { openDataImportCall } from '@openstudio/core/opendata/import-call';
import { datasetPageUrl } from '@openstudio/core/opendata/query-origin';
import type { StudioProject } from '@openstudio/core/project';
import { replacementTargets } from '@openstudio/core/replace-source';
import type { FindDataRequest } from '../opendata/request';
import type { ProposedData } from '../opendata/tools';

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
