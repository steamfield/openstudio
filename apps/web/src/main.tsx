/** Starts the editor and wires recovery from stale deployment chunks. */

import { createRoot } from 'react-dom/client';
import '@opendata-ai/openchart-core/styles.css';
import './styles/app.css';
import { App } from './app/App';
import { reloadAfterPreloadError } from './app/preload-reload';

window.addEventListener('vite:preloadError', () => {
  reloadAfterPreloadError(
    () => sessionStorage,
    () => location.reload(),
  );
});

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
