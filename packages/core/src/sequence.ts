import type { SequenceDiagnostic, SequencePoint, SequenceSpec } from '@opendata-ai/openchart-core';
import { prepareSequence } from '@opendata-ai/openchart-engine';
import { withheldColumns } from './assistant/withheld';
import { sameJson } from './document';
import type { StudioProject } from './project';
import { type RenderReport, renderReport } from './render-report/report';
import { reportSizes } from './render-report/sizes';
import type { SupportedSpec } from './spec-kind';

/** Point notes may still identify a row after its value has changed. */
export function pointNoteReminder(before: StudioProject, after: StudioProject): string | undefined {
  if (
    before.sequence &&
    after.sequence?.annotations?.some((note) => 'point' in note) &&
    !sameJson(before.spec.data, after.spec.data)
  )
    return 'The data changed. Review the wording of point notes in Steps.';
}

/** Keep the engine's field and remedy together for the editor and operation errors. */
export function sequenceProblem(d: SequenceDiagnostic): string {
  return [d.stepId, d.path, d.message, d.suggestion].filter(Boolean).join(' · ');
}

/** Check both the authored chart and the narrow reader before accepting a sequence. */
export function playbackProblem(spec: SupportedSpec, sequence: SequenceSpec): string | undefined {
  for (const size of reportSizes({ spec })) {
    const result = prepareSequence(structuredClone(spec), structuredClone(sequence), size);
    if (!result.ok) return sequenceProblem(result.diagnostics[0]);
  }
}

/** Refuse hidden predicates before resolution, so match errors cannot reveal private values. */
export function sequenceWithheld(project: StudioProject): boolean {
  const { spec, sequence } = project;
  const hidden = withheldColumns(project).rows;
  const privatePoint = (point: SequencePoint): boolean =>
    'and' in point ? point.and.some(privatePoint) : hidden.has(point.field);
  if (sequence?.annotations?.some((a) => 'point' in a && privatePoint(a.point))) return true;
  if (
    sequence &&
    [sequence.intro, ...sequence.steps].some((s) =>
      s?.spec?.transform?.some((t) => hidden.has(t.filter.field)),
    )
  )
    return true;
  return (
    !('type' in spec) &&
    [spec.encoding.x, spec.encoding.y, spec.encoding.color].some(
      (channel) => channel && 'field' in channel && channel.field && hidden.has(channel.field),
    )
  );
}

function reportText(value: string) {
  return JSON.stringify(value).slice(1, -1);
}

/** Check every destination, even when the engine stops at the first one it cannot play. */
function suspectViews(sequence: SequenceSpec, field: string, report: RenderReport): string[] {
  if (report.failure) return [];
  const series = new Set(report.sizes.flatMap((size) => size.series.map((item) => item.name)));
  function missing(point: SequencePoint): boolean {
    if ('and' in point) return point.and.some(missing);
    if (point.field !== field) return false;
    const values = 'equal' in point ? [point.equal] : 'oneOf' in point ? point.oneOf : [];
    return values.some((value) => !series.has(String(value)));
  }
  const notes = new Set(
    sequence.annotations?.flatMap((note) =>
      'point' in note && missing(note.point) ? [note.id] : [],
    ),
  );
  const views = [{ id: 'intro', spec: sequence.intro?.spec }, ...sequence.steps];
  return views.flatMap(({ id, spec }) =>
    spec?.transform?.some(({ filter }) => missing(filter)) ||
    spec?.annotations?.some(({ ref, visible }) => visible !== false && notes.has(ref))
      ? [id]
      : [],
  );
}

/** A missing name is a lead, not proof. A oneOf filter may still match another series. */
export function inspectPlayback(project: StudioProject, report?: RenderReport) {
  const { sequence, spec } = project;
  if (!sequence || sequenceWithheld(project)) return;
  const sizes = reportSizes(project);
  const color = !('type' in spec) && spec.encoding.color;
  const suspects =
    color && 'field' in color && color.field
      ? suspectViews(sequence, color.field, report ?? renderReport(project, sizes))
      : [];
  const plans = sizes.map((size) => ({
    size,
    plan: prepareSequence(structuredClone(spec), structuredClone(sequence), size),
  }));
  const failures = plans.flatMap(({ plan }) => (plan.ok ? [] : plan.diagnostics));
  const confirmed = [...new Set(failures.flatMap((d) => (d.stepId ? [d.stepId] : [])))];
  const unverified = suspects.filter((id) => !confirmed.includes(id));
  const lines: string[] = [];
  if (failures.length) lines.push('Playback blocked. Static images show the base chart only.');
  if (unverified.length) {
    const names = unverified.map(reportText).join(', ');
    lines.push(
      failures.length
        ? `Unverified steps with missing series: ${names}.`
        : `Review missing series in ${names}. Playback still works.`,
    );
  }
  return { plans, failures, confirmed, unverified, lines };
}

/** Settled views for an MCP inspection. Never include individual point coordinates. */
export function sequenceReport(project: StudioProject, report?: RenderReport): string {
  if (!project.sequence) return '';
  const playback = inspectPlayback(project, report);
  if (!playback)
    return 'Sequence details withheld because the chart uses a hidden or identity column.';
  const lines = [...playback.lines];
  for (const { size, plan } of playback.plans) {
    if (!plan.ok) {
      for (const d of plan.diagnostics) lines.push(`${size.id} · ${sequenceProblem(d)}`);
      continue;
    }
    lines.push(`${size.id} · ${plan.value.motion ? 'Timed sequence' : 'Instant steps'}`);
    for (const { id, atMs, endMs } of plan.value.schedule.intervals) {
      const target = plan.value.resolveStep(id);
      if (!target.ok) continue;
      const { series, domains, layout } = target.value;
      lines.push(
        [
          `${reportText(id)} ${atMs}–${endMs} ms`,
          series.map(reportText).join(', '),
          domains.x.map((d) => new Date(d).toISOString().replace(/T00:00:00\.000Z$/, '')).join('–'),
          `Y ${domains.y.join('–')}`,
          layout.annotations.flatMap((a) => (a.id ? [reportText(a.id)] : [])).join(', '),
        ]
          .filter(Boolean)
          .join(' · '),
      );
    }
    lines.push(...plan.warnings.map((d) => reportText(sequenceProblem(d))));
  }
  const text = lines.join('\n');
  return text.length > 2400 ? `${text.slice(0, 2350)}… Read the sequence for all step IDs.` : text;
}
