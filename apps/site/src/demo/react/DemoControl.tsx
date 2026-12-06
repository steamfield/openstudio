/**
 * The demo's one control: Pause while the script plays, Play while it is
 * paused or waiting for a coarse-pointer reader, Replay once it has played or
 * the reader took over. It renders nothing while the player is still (no
 * motion), so the server render and readers without motion never get a dead
 * button. Pressing it never counts as the reader taking over the demo.
 */
import '../styles/demo-pointer.css';
import { CONTROL_ATTRIBUTE, type DemoStatus } from '../player/controller';
import type { DemoPlayer } from './use-demo-pointer';

type ControlFace = { text: string; name: string; act: (player: DemoPlayer) => void };

const PLAY: ControlFace = { text: 'Play', name: 'Play demo', act: (player) => player.play() };
const PAUSE: ControlFace = { text: 'Pause', name: 'Pause demo', act: (player) => player.pause() };
const REPLAY: ControlFace = {
  text: 'Replay',
  name: 'Replay demo',
  act: (player) => player.replay(),
};

/** What the control says and does in each status. */
const FACES: Record<Exclude<DemoStatus, 'still'>, ControlFace> = {
  ready: PLAY,
  waiting: PAUSE,
  playing: PAUSE,
  paused: PLAY,
  done: REPLAY,
};

/** The Pause, Play or Replay button for `player`. */
export function DemoControl({ player, className }: { player: DemoPlayer; className?: string }) {
  if (player.status === 'still') return null;
  const face = FACES[player.status];
  return (
    <button
      type="button"
      className={className ? `btn btn-sm demo-control ${className}` : 'btn btn-sm demo-control'}
      aria-label={face.name}
      onClick={() => face.act(player)}
      {...{ [CONTROL_ATTRIBUTE]: '' }}
    >
      {face.text}
    </button>
  );
}
