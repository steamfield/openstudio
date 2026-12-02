/** Returns only the authorization query to the originating OpenStudio surface. */
import { CONNECT_CALLBACK, CONNECT_CHANNEL, CONNECT_SESSION } from './connect';

const status = document.querySelector<HTMLElement>('[role="status"]')!;
const returnLink = document.querySelector<HTMLAnchorElement>('a')!;
try {
  const parameters = new URLSearchParams(location.search);
  const result = {
    code: parameters.get('code'),
    state: parameters.get('state'),
    error: parameters.get('error'),
  };
  const saved = sessionStorage.getItem(CONNECT_SESSION);
  const pending: unknown = saved ? JSON.parse(saved) : null;
  if (
    saved &&
    pending &&
    typeof pending === 'object' &&
    'returnTo' in pending &&
    typeof pending.returnTo === 'string'
  ) {
    const destination = new URL(pending.returnTo, location.href);
    if (destination.origin !== location.origin) throw new Error('Invalid return address');
    // State and denial are checked by the originating surface so failures appear there too.
    sessionStorage.setItem(CONNECT_CALLBACK, JSON.stringify(result));
    location.replace(destination.href);
  } else if (result.state) {
    window.opener?.postMessage(result, location.origin);
    const channel = new BroadcastChannel(CONNECT_CHANNEL + result.state);
    channel.postMessage(result);
    channel.close();
    status.textContent = 'OpenData returned. You can close this window.';
    window.close();
  } else throw new Error('Missing connection state');
} catch {
  status.textContent = 'OpenData could not return to OpenStudio. Return and connect again.';
  returnLink.hidden = false;
}
