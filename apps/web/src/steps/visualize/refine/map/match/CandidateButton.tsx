/**
 * A region a place may mean, as a full-width "Use {region}" button: the ambiguous group's
 * candidates and a not-matched place's near matches look and act the same.
 */
import type { JSX } from 'react';
import { Button } from '../../../../../ui';

/** Props for {@link CandidateButton}. */
export interface CandidateButtonProps {
  /** The region's name as the report shows it. */
  name: string;
  /** The region's code at the button's end, where the set needs it to tell regions apart. */
  code?: string;
  /** Runs `map.assignRegion` for the place and this region. */
  onPress(): void;
}

/** "Use Baltimore city", with its code at the end when given. */
export function CandidateButton({ name, code, onPress }: CandidateButtonProps): JSX.Element {
  return (
    <Button onPress={onPress}>
      <span className="flex w-full items-baseline gap-2">
        <span className="min-w-0 truncate">{`Use ${name}`}</span>
        {code !== undefined && <span className="type-data ml-auto text-muted">{code}</span>}
      </span>
    </Button>
  );
}
