import type { SequenceDiagnostic, SequencePoint, SequenceSpec } from '@opendata-ai/openchart-core';
import { prepareSequence } from '@opendata-ai/openchart-engine';
import { withheldColumns } from './assistant/withheld';
import type { StudioProject } from './project';
import { reportSizes } from './render-report/sizes';
import type { SupportedSpec } from './spec-kind';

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

/** Settled views for an MCP inspection. Never include individual point coordinates. */
export function sequenceReport(project: StudioProject): string {
  const { spec, sequence } = project;
  if (!sequence) return '';
  if (sequenceWithheld(project))
    return 'Sequence details withheld because the chart uses a hidden or identity column.';
  const lines: string[] = [];
  for (const size of reportSizes(project)) {
    const plan = prepareSequence(structuredClone(spec), structuredClone(sequence), size);
    if (!plan.ok) {
      lines.push(`${size.id} · ${sequenceProblem(plan.diagnostics[0])}`);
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
