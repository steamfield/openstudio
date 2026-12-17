/** Describes the theme saved with the chart without opening the author's theme library. */
import type { StudioProject } from '@openstudio/core/project';
import { chartTheme } from '@openstudio/core/theme/chart-theme';
import { agentInput } from './results';

function quoted(value: string): string {
  return JSON.stringify(agentInput(value)).replaceAll('<', '\\u003c');
}

/** Report only a saved reference or a match that the editor itself recognizes. */
export function themeSummary(project: StudioProject): string {
  const { ref } = chartTheme(project);
  const label =
    ref?.name.trim() && ref.id.trim()
      ? `${quoted(ref.name)} (id ${quoted(ref.id)})`
      : 'saved snapshot with no known reference';
  return `Theme: ${label}. Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.`;
}
