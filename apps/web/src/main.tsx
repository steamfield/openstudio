/** Starts the editor, resumes a link held for sign-in and wires recovery from stale chunks. */

import { createRoot } from 'react-dom/client';
import '@opendata-ai/openchart-core/styles.css';
import './styles/app.css';
import { App } from './app/App';
import { resumeLinkAfterSignIn } from './app/link-after-sign-in';
import { OpeningFrame, Workspace } from './app/Opening';
import { installPreloadReload } from './app/preload-reload';

import { StoreOpening } from './app/StoreProvider';

installPreloadReload(window);
resumeLinkAfterSignIn(window);

const root = document.getElementById('root');
const frame = document.getElementById('workspace-opening');
if (root)
  createRoot(root).render(
    frame ? (
      <Workspace root={root} frame={frame}>
        <App />
      </Workspace>
    ) : (
      <OpeningFrame placeholder={<StoreOpening />}>
        <App />
      </OpeningFrame>
    ),
  );
