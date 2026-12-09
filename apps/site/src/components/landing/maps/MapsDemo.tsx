/**
 * The maps section's island: the state unemployment choropleth, drawn live by OpenChart through
 * `mountVisualization`, as the editor and embeds draw it. Readers hover or tab to a state to read
 * its rate. There is no scripted pointer: the map is there to be read.
 *
 * The island hydrates as the section nears the viewport, and only then loads the US states
 * boundaries (`loadBoundaries`, a dynamic import), so neither they nor the geography loader are
 * in the page's first requests. Until the live map has drawn, and without JavaScript, the
 * build-time stills (children) stand in, in a box of fixed height (maps.css), so the swap moves
 * nothing. If the boundaries or the draw fail, the still stays and the still note says so.
 */

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { DemoStill, StillNote, useHydrated, useLiveChart } from '../../../demo';
import { specFor } from '../../../lib/studio-demo';
import { type LoadedGeography, loadBoundaries } from '../../../lib/studio-map';
import { mapHeightStyle } from './map-sizes';
import { choroplethProject, MAP_GEOGRAPHY } from './maps-project';
import './maps.css';

/** The loaded US states, or the load's failure, or neither while it runs. */
type Boundaries = { states: LoadedGeography } | { failed: true } | null;

/** Loads the US states once the island has hydrated; a failure is logged once, here. */
function useStates(): Boundaries {
  const [boundaries, setBoundaries] = useState<Boundaries>(null);
  useEffect(() => {
    let current = true;
    loadBoundaries(MAP_GEOGRAPHY).then(
      (states) => {
        if (current) setBoundaries({ states });
      },
      (error: unknown) => {
        console.error('The maps section could not load the US states boundaries.', error);
        if (current) setBoundaries({ failed: true });
      },
    );
    return () => {
      current = false;
    };
  }, []);
  return boundaries;
}

/** The island. `children` is the build-time stills, one at a phone's width and one wide. */
export function MapsDemo({ children }: { children?: ReactNode }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const boundaries = useStates();
  const states = boundaries && 'states' in boundaries ? boundaries.states : null;
  const spec = useMemo(() => (states ? specFor(choroplethProject(states)) : null), [states]);
  const live = useLiveChart(hostRef, spec, { label: 'maps', waitForEntrance: false });
  const drawn = hydrated && live.state === 'drawn';
  const failed = (boundaries !== null && 'failed' in boundaries) || live.state === 'failed';

  return (
    <div className="maps-stage demo-stage" style={mapHeightStyle()}>
      {drawn ? null : <DemoStill variant="demo">{children}</DemoStill>}
      <div ref={hostRef} className="maps-host demo-live" data-drawn={drawn ? '' : undefined} />
      <StillNote failed={failed} />
    </div>
  );
}
