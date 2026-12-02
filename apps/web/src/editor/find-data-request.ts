/** The opening request handed from a public-data search to the editor. */
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { Dispatch } from 'react';
import type { ChartSession } from '../charts/chart-session';
import type { EditorCommands } from './commands/commands';
import type { EditorAction } from './state/state';

/** Consumes the request once the chart is ready; inert until the session lane implements it. */
export function useFindDataRequest(
  _session: ChartSession | null,
  _commands: EditorCommands,
  _spec: SupportedSpec,
  _dispatch: Dispatch<EditorAction>,
): void {}
