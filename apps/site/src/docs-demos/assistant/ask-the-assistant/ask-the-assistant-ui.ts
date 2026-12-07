import type { DemoCheckpoint } from '../../../demo/authoring';
export type AssistantUi = { turn: number; request: string; notice: string };
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): AssistantUi {
  const turn = Number(ui.turn ?? 0);
  if (!Number.isInteger(turn) || turn < 0 || turn > 5)
    throw new RangeError(`W15 has invalid turn ${ui.turn}.`);
  return { turn, request: ui.request ?? '', notice: '' };
}
