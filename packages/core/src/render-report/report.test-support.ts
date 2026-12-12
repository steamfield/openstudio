/** Helpers and fixtures shared by the render report tests beside it. */
import { referencePatterns } from '../../samples/patterns';
import type { ReportSize } from './report';

export const sample = (id: string) => {
  const found = referencePatterns.find((pattern) => pattern.id === id);
  if (!found) throw new Error(`Missing sample ${id}`);
  return structuredClone(found.spec);
};

export const sizes: ReportSize[] = [
  { id: 'chart', width: 768, height: 480 },
  { id: 'phone', width: 320, height: 400 },
];

export const size: ReportSize = { id: 'chart', width: 640, height: 360 };
