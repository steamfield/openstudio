/** Pure projects for the hero’s server stills and shared project hook. */
import { type DemoHistory, playCalls } from '../../../demo';
import { DESK_SAMPLE, DESK_SCRIPT_CALLS } from '../../../landing/desk';
import {
  demoContext,
  type OperationCall,
  type StudioProject,
  sampleProject,
} from '../../../lib/studio-demo';

/** The sample project before playback. UI selection belongs to HeroDesk. */
export function startDesk(): DemoHistory {
  return { project: sampleProject(DESK_SAMPLE), past: [] };
}

/** Whether the authored chart matches the start state, regardless of project metadata or identity. */
export function isStartDesk(project: StudioProject): boolean {
  return JSON.stringify(project.spec) === JSON.stringify(startDesk().project.spec);
}

/** The operation that commits the chart's title. */
export function titleCall(text: string): OperationCall {
  return { name: 'text.set', input: { key: 'title', text } };
}

let end: DemoHistory | null = null;

/**
 * The script's end project and Undo history, shared by the server stills and project hook.
 * @throws {DemoScriptError} When an operation refuses, which means the script no longer fits core.
 */
export function endDesk(): DemoHistory {
  end ??= playCalls(startDesk().project, DESK_SCRIPT_CALLS, demoContext('desk'));
  return end;
}
