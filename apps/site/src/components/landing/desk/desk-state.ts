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
 * The desk as the script leaves it, which is also what the server renders:
 * the script's operations run in order on the sample, on the Refine tab. The
 * project is built once, so a desk can tell the end state by identity.
 * @throws {DemoScriptError} When an operation refuses, which means the script no longer fits core.
 */
export function endDesk(): DemoHistory {
  if (!end) {
    const start = startDesk();
    const history = playCalls(start.project, DESK_SCRIPT_CALLS, demoContext('desk'));
    end = history;
  }
  return end;
}
