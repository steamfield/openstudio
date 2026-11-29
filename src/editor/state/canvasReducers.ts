import { EMPTY_SELECTION } from './selection';
import type { ActionReducers } from './state';

/**
 * The editor reducer's cases for suggestions, the canvas, the data view and
 * navigation memory. Pure; {@link ActionReducers} gives each its action.
 */

/** Suggestions, the canvas, the data view and navigation memory. */
export const canvasReducers = {
  questionChanged: (state, { question }) => ({ ...state, question }),
  rolesChanged: (state, { roles }) => ({ ...state, roles }),
  widthChanged: (state, { width }) => ({ ...state, width }),
  replayed: (state) => ({ ...state, replay: state.replay + 1 }),
  editingSet: (state, { editing }) => ({
    ...state,
    editing,
    previewYear: null,
    selection: EMPTY_SELECTION,
  }),
  previewYearChanged: (state, { year }) => ({ ...state, previewYear: year, editing: false }),
  selectionChanged: (state, { selection }) => ({ ...state, selection }),
  diagnosticsChanged: (state, { diagnostics }) => ({ ...state, diagnostics }),
  renderFailed: (state, { message }) => ({ ...state, renderError: message }),
  // The preview reports every successful draw, so an unchanged state keeps its identity.
  renderRecovered: (state) =>
    state.renderError === null ? state : { ...state, renderError: null },
  dataViewChanged: (state, { view }) => ({ ...state, dataView: view }),
  routeChanged: (state, { route }) =>
    route.name === 'visualize' ? { ...state, visualizeTab: route.tab } : state,
} satisfies Partial<ActionReducers>;
