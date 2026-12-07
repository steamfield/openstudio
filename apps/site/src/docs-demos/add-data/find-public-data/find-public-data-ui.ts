import type { DemoCheckpoint } from '../../../demo/authoring';
export type FindPublicDataUi = {
  screen: 'search' | 'results' | 'detail' | 'assistant';
  query: string;
  request: string;
  transcript: boolean;
};
export const START_UI: FindPublicDataUi = {
  screen: 'search',
  query: '',
  request: '',
  transcript: false,
};
/** Checkpoints are authored metadata. Refuse unknown values instead of silently seeking elsewhere. */
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): FindPublicDataUi {
  const next = { ...START_UI };
  for (const [key, value] of Object.entries(ui)) {
    if (key === 'screen' && ['search', 'results', 'detail', 'assistant'].includes(value))
      next.screen = value as FindPublicDataUi['screen'];
    else if (key === 'query' || key === 'request') next[key] = value;
    else if (key === 'transcript' && value === 'shown') next.transcript = true;
    else throw new RangeError(`W4 has an unknown checkpoint: ${key}=${value}.`);
  }
  return next;
}
