/** Starts the editor and wires recovery from stale deployment chunks. */

import { createRoot } from 'react-dom/client';
import '@opendata-ai/openchart-core/styles.css';
import './styles/app.css';
import { App } from './app/App';
import { installPreloadReload } from './app/preload-reload';

installPreloadReload(window);

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
