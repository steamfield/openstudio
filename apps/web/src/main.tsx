/** Starts the editor and wires recovery from stale deployment chunks. */

import { createRoot } from 'react-dom/client';
import '@opendata-ai/openchart-core/styles.css';
import './styles/app.css';
import { App } from './app/App';
import { Workspace } from './app/Opening';
import { installPreloadReload } from './app/preload-reload';

installPreloadReload(window);

const root = document.getElementById('root');
const frame = document.getElementById('workspace-opening');
if (root)
  createRoot(root).render(
    frame ? (
      <Workspace root={root} frame={frame}>
        <App />
      </Workspace>
    ) : (
      <App />
    ),
  );
