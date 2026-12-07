import type { DemoCheckpoint } from '../../../demo/authoring';
export type Tool = 'text' | 'range' | 'refline';
export type NotesUi = { tool: Tool | null };
export const START_UI: NotesUi = { tool: null };
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): NotesUi {
  const value = ui.tool;
  return { tool: value === 'text' || value === 'range' || value === 'refline' ? value : null };
}
