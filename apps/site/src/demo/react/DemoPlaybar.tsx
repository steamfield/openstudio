/** The sticky demo bar mirrors the control the script is using for a reader who can see only the chart. */
import '../styles/demo-playbar.css';
import { CONTROL_ATTRIBUTE } from '../player/controller';
import { DemoControl } from './DemoControl';
import type { DemoPlayer } from './use-demo';

/**
 * Shows the docked control, with an inert server shell until the player is live.
 * A failed motion load removes the shell. CSS displays the shell only where a
 * stacked layout will have a bar.
 */
export function DemoPlaybar({ player, className }: { player: DemoPlayer; className?: string }) {
  if (player.unavailable) return null;
  if (!player.docked && player.status !== 'still') return null;
  if (player.status === 'still') {
    return (
      <div className="demo-playbar demo-playbar-shell" aria-hidden="true" inert>
        <button type="button" className="btn btn-sm demo-control" tabIndex={-1} disabled>
          Play
        </button>
      </div>
    );
  }
  const caption = player.caption;
  return (
    <fieldset
      aria-label="Demo controls"
      className={className ? `demo-playbar ${className}` : 'demo-playbar'}
      {...{ [CONTROL_ATTRIBUTE]: '' }}
    >
      <DemoControl player={player} />
      <div className="demo-playbar-caption" aria-hidden="true">
        {caption?.kind === 'type' ? (
          <>
            <span className="demo-playbar-label">{caption.label}</span>
            <span className="demo-playbar-field">
              <span className="demo-playbar-field-content">
                <span className="demo-playbar-text">{caption.text}</span>
                <span className="demo-playbar-caret" />
              </span>
            </span>
          </>
        ) : caption ? (
          <span className="demo-playbar-chip">
            <span className="demo-playbar-chip-label">{caption.label}</span>
          </span>
        ) : null}
      </div>
    </fieldset>
  );
}
