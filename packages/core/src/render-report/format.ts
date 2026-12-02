import type { RenderReport } from './report';

/** Phase 1 placeholder; detailed report formatting follows in the report lane. */
export function formatReport(report: RenderReport): string {
  return report.estimated ? 'Text widths are estimated.' : 'Text widths are measured.';
}
