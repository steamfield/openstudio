/** Build-time figures with the same whole-figure sizing as the live desk. */
import { DESK_PHONE_HEIGHT, DESK_STILLS } from '../../../landing/desk';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import { compactSpec } from './compact-spec';
import { endDesk, startDesk } from './desk-state';

/**
 * Draws both states at each paper width until the player resets.
 * @throws {Error} When OpenChart cannot draw the spec.
 */
export function deskStills() {
  return [
    { state: 'end', project: endDesk().project },
    { state: 'start', project: startDesk().project },
  ].flatMap(({ state, project }) =>
    [...DESK_STILLS, { ...DESK_STILLS[1], id: 'phone', height: DESK_PHONE_HEIGHT }].map(
      ({ id, width, height }) => ({
        state,
        id,
        svg: staticSvg(
          id === 'phone' ? { ...project, spec: compactSpec(specFor(project), height) } : project,
          {
            chromeLayout: 'subtract',
            width,
            height,
            darkMode: 'page',
            idPrefix: `desk-${state}-${id}`,
          },
        ),
      }),
    ),
  );
}
