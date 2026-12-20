import type { Context } from 'hono';
import type { AccountsDeps } from '../accounts/deps';
import { document, escapeHtml } from './document';
/**
 * A 200 page that opens the landing path. The provider brought the browser here cross-site, so a
 * redirect would arrive without the new SameSite=Strict session cookie; a navigation started by
 * this same-origin page carries it.
 */
export function landingPage(c: Context, deps: AccountsDeps, landing: string): Response {
  const destination = deps.site.editorPath ? deps.site.editorPath + landing.slice(1) : landing;
  const remember = deps.site.editorPath
    ? `let ready=true;try{localStorage.setItem('openstudio:member','1')}catch{document.getElementById('continue').textContent='Allow browser storage to finish signing in';ready=false}if(ready)`
    : '';
  return document(c, 'Signing you in', {
    content: `<p class="lede">You're signed in. <a id="continue" href="${escapeHtml(destination)}">Continue to OpenStudio</a></p><script>${remember}location.replace(document.getElementById('continue').href);</script>`,
  });
}
