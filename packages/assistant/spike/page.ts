/** Connects the manual form to the provider conversation and redacted download. */

import type { Settings } from './conversation';
import { runConversation } from './conversation';
import type { Recording } from './recording';
import { redact, redactText } from './recording';

function pageElements() {
  const form = document.querySelector('form');
  const status = document.getElementById('status');
  const title = document.getElementById('title');
  const requests = document.getElementById('requests');
  const events = document.getElementById('events');
  const download = document.getElementById('download');
  const endpoint = document.getElementById('endpoint');
  if (
    !(form instanceof HTMLFormElement) ||
    !status ||
    !title ||
    !requests ||
    !events ||
    !endpoint ||
    !(download instanceof HTMLButtonElement)
  )
    throw new Error('The spike page is missing its form or output.');
  return { form, status, title, requests, events, download, endpoint };
}

const { form, status, title, requests, events, download, endpoint } = pageElements();

let recordings: Recording[] = [];
let recordingKey = '';

function field(name: string): string {
  const input = form?.elements.namedItem(name);
  return input instanceof HTMLInputElement || input instanceof HTMLSelectElement
    ? input.value.trim()
    : '';
}

function readSettings(): Settings {
  const checkbox = form?.elements.namedItem('thinking');
  return {
    provider: field('provider'),
    mode: field('mode'),
    key: field('key'),
    model: field('model'),
    baseURL: field('baseURL'),
    thinking: checkbox instanceof HTMLInputElement && checkbox.checked,
  };
}

function validation(settings: Settings): string | undefined {
  if (!settings.key || !settings.model) return 'Enter an API key and model before running.';
  if (!['openrouter', 'openai', 'anthropic', 'gemini', 'endpoint'].includes(settings.provider)) {
    return 'Choose a supported provider.';
  }
  if (!['sdk', 'fetch'].includes(settings.mode)) return 'Choose SDK or raw fetch.';
  if (settings.provider === 'endpoint') {
    if (!URL.canParse(settings.baseURL))
      return 'Enter an absolute HTTP or HTTPS base URL, including /v1 when needed.';
    const url = new URL(settings.baseURL);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return 'Use an HTTP or HTTPS base URL without credentials, query parameters or a fragment.';
    }
  }
}

function disableControls(disabled: boolean) {
  for (const control of form.elements) {
    if (
      control instanceof HTMLInputElement ||
      control instanceof HTMLSelectElement ||
      control instanceof HTMLButtonElement
    ) {
      control.disabled = disabled;
    }
  }
}

function beginRun(settings: Settings) {
  recordings = [];
  recordingKey = settings.key;
  requests.textContent = '';
  events.textContent = '';
  title.textContent = 'Title has not been set.';
  download.disabled = true;
  disableControls(true);
  status.textContent = 'Running…';
}

function observerFor(key: string) {
  let turn = 0;
  return {
    event: (text: string) => {
      events.textContent += `${redactText(text, key)}\n\n`;
    },
    request: (body: string) => {
      requests.textContent += `Request ${++turn}\n${body}\n\n`;
    },
    title: (text: string) => {
      title.textContent = `Title: ${redactText(text, key)} (Title set)`;
    },
  };
}

async function run() {
  const settings = readSettings();
  const message = validation(settings);
  if (message) {
    status.textContent = message;
    return;
  }
  beginRun(settings);
  try {
    await runConversation(settings, observerFor(settings.key), recordings);
    status.textContent = 'Completed both turns.';
  } catch (error) {
    // SDK errors can retain their request; display only the redacted message, never log the object.
    const message = error instanceof Error ? error.message : String(error);
    status.textContent = `Run failed: ${redactText(message, settings.key)}`;
  } finally {
    disableControls(false);
    download.disabled = recordings.length === 0;
  }
}

form.addEventListener('change', () => {
  endpoint.hidden = field('provider') !== 'endpoint';
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  void run();
});
download.addEventListener('click', () => {
  const blob = new Blob([redact(recordings, recordingKey)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'provider-spike-recording.json';
  anchor.click();
  URL.revokeObjectURL(url);
});
