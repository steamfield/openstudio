/**
 * Where a symbol map's size key is drawn. OpenChart 9.14 lays the size key over the map in the
 * corner it covers least, which on a narrow map, or one whose regions fill the drawing, is over
 * regions and symbols. Its `legend.position: 'bottom-right'` reserves room beside or below the
 * map for the keys instead, so a map drawn anywhere (the mount, image export, the server's
 * picture) asks for it unless the author placed the legend. Pure.
 */
import { mapOf, type SupportedSpec } from '../spec-kind';

/** `spec` with its keys placed clear of the map when it is a map with sized symbols. */
export function withSizeKeyClear<T extends SupportedSpec>(spec: T): T {
  const map = mapOf(spec);
  if (!map?.points?.size || map.legend?.position !== undefined) return spec;
  return { ...spec, legend: { ...map.legend, position: 'bottom-right' } };
}
