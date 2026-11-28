import '@opendata-ai/openchart-core/styles.css';
import '../styles/app.css';
import { onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { App } from '../App';
import { type StudioProject, serializeProject } from '../core/project';
import { DRAFT_KEY } from '../drafts';

interface StudioOptions {
  hash?: string;
  project?: StudioProject;
  viewport?: { width: number; height: number };
}

function setHash(hash: string): void {
  const url = new URL(location.href);
  url.hash = hash;
  history.replaceState(history.state, '', url);
}

/** Mounts the app at a hash with an optional saved draft. Defaults to 1280 by 900 pixels. */
export async function renderStudio({
  hash = '',
  project,
  viewport = { width: 1280, height: 900 },
}: StudioOptions = {}) {
  onTestFinished(async () => {
    await cleanup();
    localStorage.clear();
    setHash('');
  });

  localStorage.clear();
  setHash(hash);
  if (project) localStorage.setItem(DRAFT_KEY, serializeProject(project));
  await page.viewport(viewport.width, viewport.height);

  const studio = await render(<App />);
  await document.fonts.ready;
  return { ...studio, userEvent };
}
