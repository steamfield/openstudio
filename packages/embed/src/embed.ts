/** Classic-script entry: importing the loader API itself has no side effects. */
import { loadEmbeds } from './loader';

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => loadEmbeds(), { once: true });
} else {
  loadEmbeds();
}
