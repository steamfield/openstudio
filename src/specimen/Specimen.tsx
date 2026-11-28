import { ActionSpecimens } from './ActionSpecimens';
import { InputSpecimens } from './InputSpecimens';
import { OverlaySpecimens } from './OverlaySpecimens';
import { StatusSpecimens } from './StatusSpecimens';

/**
 * The specimen page at `#/specimen`: every primitive in `src/ui` in its states,
 * each under a region named after the component, with a readout of its current
 * value. It holds only local state and is linked from nowhere.
 */
export function Specimen() {
  return (
    <div data-ui className="min-h-screen bg-canvas type-body text-ink">
      <main className="mx-auto max-w-240 px-4 py-8 sm:px-8">
        <h1 className="type-headline pb-2 text-ink">Primitives</h1>
        <p className="pb-6 text-ink-2">
          Every control in the editor, in its states. Each block is named after its component.
        </p>
        <ActionSpecimens />
        <InputSpecimens />
        <OverlaySpecimens />
        <StatusSpecimens />
      </main>
    </div>
  );
}
