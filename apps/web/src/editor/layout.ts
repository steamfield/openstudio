/** Works out the editor frame's columns from the panel preferences and the window width. */

import { type LayoutPrefs, MIN_PANEL_WIDTH, type PanelSide } from './state/browser-settings';

/** The narrowest desk that still shows a chart at a useful size beside both panels. */
export const MIN_DESK_WIDTH = 560;

/** One docked panel's place in the frame. */
export interface PanelPlace {
  side: PanelSide;
  /** 1-based grid column. */
  column: number;
  width: number;
  /** The widest the splitter may make it while the desk keeps its minimum. */
  maxWidth: number;
}

/** The frame's columns and where each region sits. */
export interface FrameLayout {
  template: string;
  canvasColumn: number;
  assistant?: PanelPlace;
  /** The inspector, or the Publish step's aside. Absent on Data, when hidden, or displaced. */
  aside?: PanelPlace;
  /** True when the open assistant took the inspector's room because both don't fit. */
  displaced: boolean;
}

/** Inputs to {@link frameLayout}. */
export interface FrameInput {
  prefs: LayoutPrefs;
  frameWidth: number;
  assistantOpen: boolean;
  step: 'data' | 'visualize' | 'publish';
}

function clamp(width: number, max: number): number {
  return Math.max(MIN_PANEL_WIDTH, Math.min(width, max));
}

/**
 * Left panels outermost first, the desk, then right panels innermost first; on a shared edge the
 * assistant is outermost. Both panels show while the desk keeps {@link MIN_DESK_WIDTH}; otherwise
 * the open assistant takes the inspector's room on its own side.
 * @throws Never.
 */
export function frameLayout({ prefs, frameWidth, assistantOpen, step }: FrameInput): FrameLayout {
  const asideWanted = step === 'publish' || (step === 'visualize' && !prefs.inspectorHidden);
  const fits =
    frameWidth -
      clamp(prefs.assistantWidth, Number.POSITIVE_INFINITY) -
      clamp(prefs.inspectorWidth, Number.POSITIVE_INFINITY) >=
    MIN_DESK_WIDTH;
  const displaced = assistantOpen && asideWanted && !fits;
  const showsAside = asideWanted && !displaced;

  const room = (other: number) => Math.max(MIN_PANEL_WIDTH, frameWidth - MIN_DESK_WIDTH - other);
  const assistantWidth = assistantOpen
    ? clamp(prefs.assistantWidth, room(showsAside ? prefs.inspectorWidth : 0))
    : 0;
  const asideWidth = showsAside
    ? clamp(prefs.inspectorWidth, room(assistantOpen ? assistantWidth : 0))
    : 0;

  type Slot = { id: 'assistant' | 'aside'; side: PanelSide; width: number; maxWidth: number };
  const slots: Slot[] = [];
  if (assistantOpen)
    slots.push({
      id: 'assistant',
      side: prefs.assistantSide,
      width: assistantWidth,
      maxWidth: room(asideWidth),
    });
  if (showsAside)
    slots.push({
      id: 'aside',
      side: prefs.inspectorSide,
      width: asideWidth,
      maxWidth: room(assistantWidth),
    });
  // The assistant comes first in `slots`, so it is outermost on the left and, reversed, on the right.
  const left = slots.filter((slot) => slot.side === 'left');
  const right = slots.filter((slot) => slot.side === 'right').reverse();
  const ordered = [...left, null, ...right];

  const layout: FrameLayout = {
    template: ordered.map((slot) => (slot ? `${slot.width}px` : 'minmax(0,1fr)')).join(' '),
    canvasColumn: left.length + 1,
    displaced,
  };
  ordered.forEach((slot, index) => {
    if (!slot) return;
    layout[slot.id] = {
      side: slot.side,
      column: index + 1,
      width: slot.width,
      maxWidth: slot.maxWidth,
    };
  });
  return layout;
}
