/** Separates supported calendar references from quantities in drafted text. */
import { readAssignment } from '../chart-types/assign';
import { fieldType } from '../document';
import { columnYears } from '../opendata/source-coverage';
import { periodYears, projectPeriod, sourceFacts, verifiedYears } from '../opendata/source-facts';
import type { OperationName } from '../operations/types';
import type { StudioProject } from '../project';
import { transformWrites } from '../recipe/transforms';
import { chartOf, mapOf, tableOf } from '../spec-kind';
import type { FigureSource } from './figures';
import { withheldColumns } from './withheld';

/** The destination of one piece of model-written text. */
export interface DraftField {
  operation: OperationName | 'start_candidate' | 'suggest_text';
  field: string;
}

/** Calendar fields and their derived columns cannot substantiate quantities. */
export function periodFields(project: StudioProject) {
  const labels = new Set<string>();
  const fields = new Set<string>();
  for (const rows of [project.source, project.spec.data, mapOf(project.spec)?.points?.data ?? []]) {
    const metadata = rows === project.source ? project.sourceFields : project.spec.fields;
    for (const name of new Set(rows.flatMap(Object.keys))) {
      const type = fieldType(rows, name, metadata);
      const years = columnYears(rows, name, type);
      if (years) fields.add(name);
      if (years === 'ambiguous' && type === 'text') labels.add(name);
    }
  }
  for (const step of project.recipe) {
    if (step.kind === 'derive')
      for (const output of transformWrites(step.transform)) {
        if (output.field && fields.has(output.field)) fields.add(output.name);
      }
    if (step.kind === 'stack' && step.columns.some((name) => fields.has(name)))
      fields.add(step.value);
  }
  return { fields, labels };
}

function allowedYears(source: FigureSource): Set<string> {
  const project = source.proposed ?? source.project;
  const { spec, recipe } = project;
  const withheld = withheldColumns(project);
  const facts = sourceFacts(project, { accepted: source.sourceAccepted ?? false });
  const years = facts ? periodYears(facts) : verifiedYears(projectPeriod(project));
  const map = mapOf(spec);
  const measure = map?.points ? map.points.size?.field : map?.encoding.color?.field;
  if (measure && !withheld.points.has(measure)) years.push(measure);
  const { values = [], end = [] } = readAssignment(spec, recipe);
  return new Set(
    [...years, ...values, ...end, ...(source.comparisonYears ?? [])].filter(
      (year) => /^(?:19\d\d|20\d\d|2100)$/.test(year) && !withheld.rows.has(year),
    ),
  );
}

function heading(project: StudioProject, draft?: DraftField) {
  if (draft?.operation === 'axis.setTitle' && (draft.field === 'x' || draft.field === 'y'))
    return chartOf(project.spec)?.encoding[draft.field]?.field;
  if (draft?.operation === 'tableColumn.setHeading')
    return tableOf(project.spec)?.columns.find((column) => column.key === draft.field)?.key;
}

const yearsInText =
  /(?<![\p{L}\p{N}\p{Sc}.+−-])(?:(?:from\s+)?(\d{4})\s+to\s+(\d{4})|(\d{4})\s*[–-]\s*(\d{4})|(\d{4}))(?![\p{L}\p{N}%\p{Sc}]|[.,]\d)/giu;

/** Capitalized, so the verb “may” before a quantity is not a month. */
const monthBefore =
  /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?$/;

function singleYearPosition(before: string, after: string) {
  if (!before && !after) return true;
  if (before.endsWith('(') && after.startsWith(')')) return true;
  if (before.endsWith(',') && (!after || /^[,.;:!?]/.test(after))) return true;
  return monthBefore.test(before) || /\b(in|for|during|since)$/i.test(before);
}

/** Removes only the year occurrences that the surrounding words and proposed mapping support. */
export function periodClaims(text: string, source: FigureSource, draft?: DraftField) {
  const label = text.trim();
  if (/^\d+$/.test(label) && heading(source.proposed ?? source.project, draft) === label)
    return { text: '' };
  if (!/\d{4}/.test(text)) return { text };
  const years = allowedYears(source);
  const ambiguous = /^(\d{4})\s+sales$/i.exec(label);
  if (ambiguous && years.has(ambiguous[1])) return { text, ambiguous: ambiguous[1] };
  const remaining = text.replace(yearsInText, (match, from, to, start, end, year, index) => {
    if (
      year &&
      !singleYearPosition(
        text.slice(0, index).trimEnd(),
        text.slice(index + match.length).trimStart(),
      )
    )
      return match;
    const references: string[] = year ? [year] : [from ?? start, to ?? end];
    return references.filter((value) => !years.has(value)).join(' ') || ' ';
  });
  return { text: remaining };
}
