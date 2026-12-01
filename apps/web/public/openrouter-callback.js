/** Returns a valid authorization code to the originating tab or its saved chart. */

const status = document.querySelector('[role="status"]');
const parameters = new URLSearchParams(location.search);
const code = parameters.get('code');
const state = parameters.get('state');
const sessionKey = 'openstudio-openrouter-signin';

function finishCallback() {
  if (!code?.trim() || !state?.trim()) {
    status.textContent = 'OpenRouter did not return a code and state. Start sign-in again.';
    return;
  }
  const saved = sessionStorage.getItem(sessionKey);
  if (saved) {
    const pending = JSON.parse(saved);
    if (pending.state !== state) {
      status.textContent = 'OpenRouter sign-in did not match this tab. Start sign-in again.';
      return;
    }
    const returnTo = new URL(pending.returnTo);
    if (returnTo.origin !== location.origin) {
      status.textContent = 'The saved return address is invalid. Start sign-in again.';
      return;
    }
    sessionStorage.setItem('openstudio-openrouter-callback', JSON.stringify({ code, state }));
    location.replace(returnTo.href);
    return;
  }
  const channel = new BroadcastChannel(`openstudio-openrouter-${state}`);
  channel.postMessage({ code, state });
  channel.close();
  status.textContent = 'OpenRouter sign-in returned. You can close this window.';
}

try {
  finishCallback();
} catch (error) {
  console.error('OpenRouter callback could not finish.', error);
  status.textContent = 'OpenRouter sign-in could not finish. Return to OpenStudio and try again.';
}
