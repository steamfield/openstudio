/** The sticky control and mirrored caption for a docked demo. */
import './demo-playbar.css';
import { CONTROL_ATTRIBUTE } from './controller';
import { DemoControl } from './DemoControl';
import type { DemoPlayer } from './use-demo-pointer';

/** Shows the docked player's control and current caption. */
export function DemoPlaybar({ player, className }: { player: DemoPlayer; className?: string }) {
  if (!player.docked || player.status === 'still') return null;
  const caption = player.caption;
  return (
    <div
      className={className ? `demo-playbar ${className}` : 'demo-playbar'}
      {...{ [CONTROL_ATTRIBUTE]: '' }}
    >
      <DemoControl player={player} />
      <div className="demo-playbar-caption" aria-hidden="true">
        {caption?.kind === 'type' ? (
          <>
            <span className="demo-playbar-label">{caption.label}</span>
            <span className="demo-playbar-field">
              <span className="demo-playbar-text">{caption.text}</span>
              <span className="demo-playbar-caret" />
            </span>
          </>
        ) : caption ? (
          <span className="demo-playbar-chip">{caption.label}</span>
        ) : null}
      </div>
    </div>
  );
}
