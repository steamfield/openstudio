import type { SequenceDiagnostic, SequenceSpec } from '@opendata-ai/openchart-core';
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

/** Settled views for an MCP inspection. Never include individual point coordinates. */
export function sequenceReport(project: StudioProject): string {
  const { spec, sequence } = project;
  if (!sequence) return '';
  const hidden = withheldColumns(project).rows;
  if (
    !('type' in spec) &&
    [spec.encoding.x, spec.encoding.y, spec.encoding.color].some(
      (field) => field && 'field' in field && field.field && hidden.has(field.field),
    )
  )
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
      const { series, domains, annotations } = target.value;
      lines.push(
        [
          `${id} ${atMs}–${endMs} ms`,
          series.join(', '),
          domains.x.map((d) => new Date(d).toISOString().slice(0, 10)).join('–'),
          `Y ${domains.y.join('–')}`,
          annotations.map((a) => a.id).join(', '),
        ]
          .filter(Boolean)
          .join(' · '),
      );
    }
    lines.push(...plan.warnings.map(sequenceProblem));
  }
  const text = lines.join('\n');
  return text.length > 2400 ? `${text.slice(0, 2350)}… Read the sequence for all step IDs.` : text;
}
