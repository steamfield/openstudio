/** Returns an authorization code to its tab and offers a route back after a refusal. */

const status = document.querySelector('[role="status"]');
const returnLink = document.querySelector('a');
const parameters = new URLSearchParams(location.search);
const code = parameters.get('code');
const state = parameters.get('state');
const sessionKey = 'openstudio-openrouter-signin';
let returnTo = './';

function showFailure(message) {
  status.textContent = message;
  returnLink.href = returnTo;
  returnLink.hidden = false;
}

function savedReturnTo(pending) {
  if (!pending || typeof pending.returnTo !== 'string') return null;
  const destination = new URL(pending.returnTo, location.href);
  return destination.origin === location.origin ? destination.href : null;
}

function finishCallback() {
  const saved = sessionStorage.getItem(sessionKey);
  const pending = saved ? JSON.parse(saved) : null;
  const destination = savedReturnTo(pending);
  returnTo = destination ?? './';
  if (!code?.trim() || !state?.trim()) {
    showFailure(
      'OpenRouter did not return a code and state. Return to OpenStudio to start sign-in again.',
    );
    return;
  }
  if (saved) {
    if (pending?.state !== state) {
      showFailure(
        'OpenRouter sign-in did not match this tab. Return to OpenStudio to start sign-in again.',
      );
      return;
    }
    if (!destination) {
      showFailure(
        'The saved return address is invalid. Return to OpenStudio to start sign-in again.',
      );
      return;
    }
    sessionStorage.setItem('openstudio-openrouter-callback', JSON.stringify({ code, state }));
    location.replace(destination);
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
  showFailure(
    'OpenRouter sign-in could not finish. Return to OpenStudio and start sign-in again from there.',
  );
}
