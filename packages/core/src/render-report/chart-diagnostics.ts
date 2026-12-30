/** Chart diagnostics shared by the editor and the render report. */
import type { ChartLayout, ChartSpec, DesignDiagnostic } from '@opendata-ai/openchart-core';
import { diagnoseChart } from '@opendata-ai/openchart-engine';
import { highlightOf } from '../refine/color-controls';
import { noteOverlaps } from './note-overlap';

/**
 * Keeps OpenChart's advice unless the color channel already highlights a focus.
 * @throws {Error} When OpenChart cannot diagnose the layout.
 */
export function chartDiagnostics(chart: ChartSpec, layout: ChartLayout): DesignDiagnostic[] {
  const diagnostics = [...diagnoseChart(chart, layout), ...noteOverlaps(layout)];
  if (!highlightOf(chart).length) return diagnostics;
  return diagnostics.filter(({ code }) => code !== 'color.crowded');
}
