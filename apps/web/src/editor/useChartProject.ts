/** Tracks the chart's live filing independently of the editor's autosave state. */
import { EXAMPLES_ID } from '@openstudio/library/projects';
import { useEffect, useState } from 'react';
import { formatAppRoute } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { onProjectsChanged, onStoreReconnect } from '../charts/library-events';

interface Origin {
  name: string;
  href: string;
}

/** A project link stays live while another tab moves or renames the group. */
export function useChartProject(chartId: string, initialId?: string) {
  const { store } = useChartStore();
  const [origin, setOrigin] = useState<Origin>();
  useEffect(() => {
    let generation = 0;
    async function read(initial: boolean): Promise<Origin | undefined> {
      const id = initial ? initialId : (await store.getMeta(chartId))?.projectId;
      if (!id) return;
      if (id === EXAMPLES_ID) return { name: 'Examples', href: '#/examples' };
      const project = (await store.projects.list()).find((group) => group.id === id);
      if (project)
        return {
          name: project.name,
          href: formatAppRoute({ name: 'library', place: { projectId: id } }),
        };
    }
    function refresh(initial = false) {
      const request = ++generation;
      void read(initial).then(
        (value) => {
          if (request === generation) setOrigin(value);
        },
        (error: unknown) => {
          if (request !== generation) return;
          console.error('Could not load the project link for this chart.', error);
          setOrigin(undefined);
        },
      );
    }
    refresh(true);
    const stop = onProjectsChanged(refresh);
    const stopReconnect = onStoreReconnect(refresh);
    return () => {
      generation++;
      stop();
      stopReconnect();
    };
  }, [chartId, store, initialId]);
  return origin;
}
