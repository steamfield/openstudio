/** The assistant panel. A placeholder until lane 4/b builds it. */

import { Button } from '../ui';

/** What the shell passes the panel. */
export interface AssistantPanelProps {
  onClose(): void;
}

/** Renders the assistant panel region. */
export default function AssistantPanel({ onClose }: AssistantPanelProps) {
  return (
    <section aria-label="Assistant" className="flex flex-col gap-2 p-3">
      <Button variant="secondary" onPress={onClose}>
        Close
      </Button>
    </section>
  );
}
