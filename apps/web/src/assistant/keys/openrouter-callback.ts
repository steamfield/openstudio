/** Returns an authorization code to its tab and offers a route back after a refusal. */

import {
  OPENROUTER_CALLBACK_KEY,
  OPENROUTER_CHANNEL_PREFIX,
  OPENROUTER_SESSION_KEY,
} from './openrouter-names';

const status = document.querySelector<HTMLElement>('[role="status"]')!;
const returnLink = document.querySelector<HTMLAnchorElement>('a')!;
const parameters = new URLSearchParams(location.search);
const code = parameters.get('code');
const state = parameters.get('state');
let returnTo = './';

function showFailure(message: string): void {
  status.textContent = message;
  returnLink.href = returnTo;
  returnLink.hidden = false;
}

function savedReturnTo(pending: unknown): string | null {
  if (
    !pending ||
    typeof pending !== 'object' ||
    !('returnTo' in pending) ||
    typeof pending.returnTo !== 'string'
  )
    return null;
  const destination = new URL(pending.returnTo, location.href);
  return destination.origin === location.origin ? destination.href : null;
}

function finishCallback(): void {
  const saved = sessionStorage.getItem(OPENROUTER_SESSION_KEY);
  const pending: unknown = saved ? JSON.parse(saved) : null;
  const destination = savedReturnTo(pending);
  returnTo = destination ?? './';
  if (!state?.trim()) {
    showFailure(
      'OpenRouter did not return a code and state. Return to OpenStudio to start sign-in again.',
    );
    return;
  }
  const result =
    parameters.has('error') || !code?.trim() ? { state, error: 'not_connected' } : { state, code };
  if (saved) {
    if (
      !pending ||
      typeof pending !== 'object' ||
      !('state' in pending) ||
      pending.state !== state
    ) {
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
    sessionStorage.setItem(OPENROUTER_CALLBACK_KEY, JSON.stringify(result));
    location.replace(destination);
    return;
  }
  const channel = new BroadcastChannel(`${OPENROUTER_CHANNEL_PREFIX}${state}`);
  channel.postMessage(result);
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
