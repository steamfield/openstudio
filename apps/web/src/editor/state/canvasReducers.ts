import type { ActionReducers } from './state';

/**
 * The editor reducer's cases for suggestions, the canvas, the data view and
 * navigation memory. Pure; {@link ActionReducers} gives each its action.
 */

/** Suggestions, the canvas, the data view and navigation memory. @throws Never. */
export const canvasReducers = {
  placementToolChanged: (state, { tool }) =>
    state.placementTool === tool ? state : { ...state, placementTool: tool },
  ticksReported: (state, { ticks }) =>
    JSON.stringify(state.drawnTicks) === JSON.stringify(ticks)
      ? state
      : { ...state, drawnTicks: ticks },
  placementReported: (state, { ids }) =>
    state.unplaced.length === ids.length && state.unplaced.every((id, index) => id === ids[index])
      ? state
      : { ...state, unplaced: ids },
  questionChanged: (state, { question }) => ({ ...state, question }),
  rolesChanged: (state, { roles }) => ({ ...state, roles }),
  zoomChanged: (state, { zoom }) => ({ ...state, zoom }),
  widthChanged: (state, { width }) => ({ ...state, width }),
  previewWidthChanged: (state, { width }) =>
    state.previewWidth === width ? state : { ...state, previewWidth: width },
  replayed: (state) => ({ ...state, replay: state.replay + 1 }),
  previewYearChanged: (state, { year }) => ({ ...state, previewYear: year }),
  diagnosticsChanged: (state, { diagnostics }) => ({ ...state, diagnostics }),
  renderFailed: (state, { message }) => ({ ...state, renderError: message }),
  // The preview reports every successful draw, so an unchanged state keeps its identity.
  renderRecovered: (state) =>
    state.renderError === null ? state : { ...state, renderError: null },
  dataViewChanged: (state, { view }) => ({ ...state, dataView: view }),
  routeChanged: (state, { route }) =>
    route.name === 'visualize'
      ? {
          ...state,
          visualizeTab: route.tab,
          previewYear: route.tab === 'annotate' ? null : state.previewYear,
          placementTool: route.tab === 'annotate' ? state.placementTool : null,
        }
      : state.placementTool === null
        ? state
        : { ...state, placementTool: null },
} satisfies Partial<ActionReducers>;
