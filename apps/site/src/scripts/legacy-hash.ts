/**
 * The head script on `/` that forwards links made before the editor moved to `/app/`
 * (plans/deliver-landing-site.md, Decision 1). The editor's routes live in the hash
 * (`/#/chart/<id>`, `/#/new/find?q=`), which never reaches the server, so a redirect
 * rule can't see them; this runs first in the landing page's head and replaces the
 * address before anything paints. A query on such a link moves with it. The landing
 * page's own anchors (`/#tables`) don't start with `#/` and stay put. It is inlined
 * as text, so astro.config.mjs can allow it in the CSP by its hash.
 */
import { site } from '../config';

/** The script's text, inlined at the top of BaseLayout's head on `/` only. */
export const legacyHashScript = `if (location.hash.startsWith("#/")) location.replace(${JSON.stringify(site.editorUrl)} + location.search + location.hash);`;
