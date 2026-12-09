/** Map mounting and observation pins. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { createGeoMap, type GeoMapInstance } from '@opendata-ai/openchart-vanilla';
import { drawnMapDescription } from '@openstudio/core/geography/drawn-description';
import { withReaderNames } from '@openstudio/core/geography/reader-names';
import { withSizeKeyClear } from '@openstudio/core/geography/size-key';
import { withNamedSymbols } from '@openstudio/core/geography/symbol-labels';
import { REGION_KEY_FIELD } from '@openstudio/core/geography/types';
import { mapOf } from '@openstudio/core/spec-kind';
import type { CreateRenderer } from './renderer';

/**
 * Whether OpenChart draws `map` in views: a named topology object, a fit object, a source plane,
 * detail layers or insets, the same settings its compiler checks.
 */
function drawsInViews({ geo }: GeoMapSpec): boolean {
  return (
    geo.objectKey !== undefined ||
    geo.fitObjectKey !== undefined ||
    geo.sourcePlane !== undefined ||
    !!geo.detailLayers?.length ||
    !!geo.insets?.length
  );
}

/**
 * `map` without its entrance when OpenChart draws it in views. OpenChart 9.14 renders the
 * features of a map in views without their entrance color (`--oc-feature-fill`), so the entrance
 * fades every region to black until it ends; drawing such a map at once shows its real colors.
 */
function withSafeEntrance(map: GeoMapSpec): GeoMapSpec {
  return drawsInViews(map) ? { ...map, animation: false } : map;
}

/**
 * `map` as the mount draws it: regions named by their display names, symbols no column labels
 * named, the size key clear of the map, and a safe entrance.
 */
function drawnMap(map: GeoMapSpec): GeoMapSpec {
  return withSafeEntrance(withSizeKeyClear(withNamedSymbols(withReaderNames(map))));
}

/**
 * `map` described by the regions it draws, when OpenChart's own description counts more (see
 * `drawnMapDescription`). Undefined when the description already counts what is drawn.
 */
function describedAsDrawn(map: GeoMapSpec, instance: GeoMapInstance): GeoMapSpec | undefined {
  const { altText } = instance.layout.a11y;
  const description = drawnMapDescription(map, altText, instance.layout.features.length);
  if (description === altText) return undefined;
  return { ...map, a11y: { ...map.a11y, description } };
}

/** Draws `map` on `instance` again with its description fixed when it counts undrawn regions. */
function describeDrawnRegions(map: GeoMapSpec, instance: GeoMapInstance): void {
  const described = describedAsDrawn(map, instance);
  if (described) instance.update(described);
}

/**
 * A clicked mark's row as pinned evidence: a region's name first unless a column of the row
 * already says it, and without the internal `Region id`, which names nothing a reader knows.
 */
function evidenceOf(name: string | undefined, data: Record<string, unknown>) {
  const { [REGION_KEY_FIELD]: _regionId, ...shown } = data;
  return name && !Object.values(shown).includes(name) ? { Region: name, ...shown } : shown;
}

/** Whether `target` is the region OpenChart is showing as hovered. */
function isHoveredRegion(target: EventTarget | null): target is SVGElement {
  return target instanceof SVGElement && target.classList.contains('oc-map-feature--hover');
}

/**
 * Keeps the hovered region in place so a click or tap reaches it, and gives it focus once the
 * click has landed. OpenChart 9.14 raises a hovered region by moving it to the end of its group,
 * and moves it back whenever that region is entered again or takes focus. The browser sends a
 * moved region another mouseenter, so it moved every frame, and the press itself focused it and
 * moved it once more. A press and release around a move never make a click on the region, so a
 * region could only be pinned from the keyboard. In the capture phase this stops the repeat
 * mouseenter and keeps the press from moving focus. Focus given after the click lets the reader's
 * next arrow key or Shift+Tab carry on from that region. Returns the function that stops listening.
 */
function holdHoveredRegion(container: HTMLElement): () => void {
  const reentry = (event: Event) => {
    if (isHoveredRegion(event.target)) event.stopPropagation();
  };
  const press = (event: Event) => {
    if (isHoveredRegion(event.target)) event.preventDefault();
  };
  const landed = (event: Event) => {
    const region = event.target;
    if (!isHoveredRegion(region)) return;
    // Focus on a raised region ends its hover, which puts it back in its place and so blurs it.
    // Ending the hover first leaves the region where it is when it takes focus.
    region.dispatchEvent(new MouseEvent('mouseleave'));
    region.focus({ preventScroll: true });
  };
  container.addEventListener('mouseenter', reentry, true);
  container.addEventListener('mousedown', press, true);
  container.addEventListener('click', landed);
  return () => {
    container.removeEventListener('mouseenter', reentry, true);
    container.removeEventListener('mousedown', press, true);
    container.removeEventListener('click', landed);
  };
}

/** Creates the map renderer and its interaction lifecycle.
 * @throws {Error} When the spec has the wrong kind or OpenChart cannot draw it.
 */
export const createRenderer: CreateRenderer = (container, spec, options) => {
  const map = mapOf(spec);
  if (!map) throw new Error('The visualization requires a map spec.');
  const first = drawnMap(map);
  const instance = createGeoMap(container, first, {
    darkMode: options.darkMode,
    onMarkClick: (event) => {
      if (!event.data) return;
      const datum = evidenceOf(event.name, event.data);
      options.onInspect?.({
        preview: null,
        pinned: [
          { observation: JSON.stringify(datum), persistent: false, datum, state: 'visible' },
        ],
        announcement: 'Observation pinned.',
      });
    },
  });
  describeDrawnRegions(first, instance);
  const releaseHover = holdHoveredRegion(container);
  return {
    drawn: { kind: 'map', instance },
    layout: null,
    update(spec) {
      const next = mapOf(spec);
      if (!next) throw new Error('The visualization requires a map spec.');
      const drawn = drawnMap(next);
      instance.update(drawn);
      describeDrawnRegions(drawn, instance);
    },
    setDarkMode(mode) {
      instance.setTheme({ darkMode: mode });
    },
    destroy() {
      releaseHover();
      instance.destroy();
    },
  };
};
