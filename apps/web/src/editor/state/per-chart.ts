/** Resets the view state shared by chart opens and in-chart imports. */
import { initialSocial } from './social';
import type { EditorState } from './state';

/** Clears selections, assistant prompts and overlays belonging to the previous chart data. */
export function perChartReset(state: EditorState): Partial<EditorState> {
  return {
    social: initialSocial(),
    assistantRequest: null,
    assistantSetupVisible: false,
    roles: {},
    previewYear: null,
    selectionResets: state.selectionResets + 1,
    tableColumn: null,
    selectedPart: null,
    requestTarget: null,
    selectedMark: null,
    markDrafts: new Map(),
    markedChange: null,
    changeReveal: null,
    focusRequest: null,
    unplaced: [],
    drawnTicks: {},
    placementTool: null,
    revealedCell: null,
    dialog: null,
    importDraft: null,
    patch: null,
  };
}
