/** Loads each renderer once, retrying a chunk whose previous import failed. */
import type { MountedVisualization } from './index';
import type { CreateRenderer } from './renderer';

type Kind = MountedVisualization['kind'] | 'sequence';
const renderers: Partial<Record<Kind, CreateRenderer>> = {};
const loading: Partial<Record<Kind, Promise<CreateRenderer>>> = {};

/** Returns a loaded factory synchronously, or shares its pending import. */
export function loadRenderer(kind: Kind): CreateRenderer | Promise<CreateRenderer> {
  const loaded = renderers[kind];
  if (loaded) return loaded;
  return (loading[kind] ??= (
    kind === 'sequence'
      ? import('./sequence')
      : kind === 'table'
        ? import('./table')
        : kind === 'map'
          ? import('./map')
          : import('./chart')
  ).then(
    (module) => {
      renderers[kind] = module.createRenderer;
      return module.createRenderer;
    },
    (reason) => {
      delete loading[kind];
      throw reason;
    },
  ));
}
