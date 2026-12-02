/** Returns only the authorization query to the originating OpenStudio surface. */
import { removeSessionItem } from '../shared/session-storage';
import { CONNECT_CALLBACK, CONNECT_CHANNEL, CONNECT_SESSION } from './connect-names';

const status = document.querySelector<HTMLElement>('[role="status"]')!;
const returnLink = document.querySelector<HTMLAnchorElement>('a')!;
let returnTo = './';
try {
  const parameters = new URLSearchParams(location.search);
  const result = {
    code: parameters.get('code'),
    state: parameters.get('state'),
    error: parameters.get('error'),
  };
  const saved = sessionStorage.getItem(CONNECT_SESSION);
  const pending: unknown = saved ? JSON.parse(saved) : null;
  let destination: URL | undefined;
  if (
    pending &&
    typeof pending === 'object' &&
    'returnTo' in pending &&
    typeof pending.returnTo === 'string'
  ) {
    destination = new URL(pending.returnTo, location.href);
    if (destination.origin !== location.origin || destination.username || destination.password)
      throw new Error('Invalid return address');
    returnTo = destination.href;
  }
  if (saved) {
    if (!destination) throw new Error('Invalid return address');
    // State and denial are checked by the originating surface so failures appear there too.
    sessionStorage.setItem(CONNECT_CALLBACK, JSON.stringify(result));
    location.replace(destination.href);
  } else {
    if (!result.state?.trim()) throw new Error('Missing connection state');
    const channel = new BroadcastChannel(CONNECT_CHANNEL + result.state);
    channel.postMessage(result);
    channel.close();
    status.textContent = 'OpenData returned. You can close this window.';
    window.close();
  }
} catch (cause) {
  console.error('OpenData callback could not finish.', {
    errorClass: cause instanceof Error ? cause.name : typeof cause,
  });
  removeSessionItem(CONNECT_SESSION);
  removeSessionItem(CONNECT_CALLBACK);
  status.textContent = 'OpenData could not return to OpenStudio. Return and connect again.';
  returnLink.href = returnTo;
  returnLink.hidden = false;
}
