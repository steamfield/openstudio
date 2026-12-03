/**
 * The faces the themes section's renders are drawn in, loaded on the page by
 * importing this module: Source Serif 4 for Broadsheet, Inter for Quarterly and
 * Nunito for Loud. The build lays the renders out in the same files
 * (studio-export.ts), so the browser draws each chart in the face it was
 * measured with. Each render's first family must be its entry here
 * (themes.test.ts), and each entry must load (themes.browser.test.tsx).
 */
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-500.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './theme-fonts.css';

/** Each theme's face, by theme id. */
export const THEME_FACES: Readonly<Record<string, string>> = {
  broadsheet: 'Source Serif 4',
  quarterly: 'Inter',
  loud: 'Nunito',
};
