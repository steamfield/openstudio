/** Real operation state shared by the fixture and the hook's browser tests. */
import {
  demoContext,
  type OperationCall,
  type StudioProject,
  sampleProject,
} from '../../../lib/studio-demo';
import { playCalls } from '../../state/demo-history';
import { CALLS } from './meta';

const SAMPLE = sampleProject('line');
export const context = () => demoContext('fixture', () => 1000);
export const start = () => structuredClone(SAMPLE);
export const end = () => playCalls(start(), CALLS, context());
export const fieldCall = (
  _project: StudioProject,
  key: string,
  text: string,
): OperationCall | null =>
  key === 'title' || key === 'subtitle' ? { name: 'text.set', input: { key, text } } : null;
export function fieldValue(project: StudioProject, key: string): string | undefined {
  if (key !== 'title' && key !== 'subtitle') return undefined;
  const value = project.spec.chrome?.[key];
  return typeof value === 'string' ? value : (value?.text ?? '');
}
