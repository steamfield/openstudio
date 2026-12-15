/** Edit one settled view while the saved project remains available for cancel. */
import type { SequenceSpec, SequenceStep } from '@opendata-ai/openchart-core';
export interface SequenceViewProps {
  sequence: SequenceSpec;
  step: SequenceStep;
  series: string[];
  finish: (id?: string) => void;
}
export function SequenceViewEditor(_props: SequenceViewProps): React.JSX.Element {
  throw new Error('View editor not implemented');
}
