/** Connects the manual form to the provider conversation and redacted download. */

import type { Settings } from './conversation';
import { runConversation } from './conversation';
import type { Recording, RecordingMetadata } from './recording';
import { recordingFilename, redact, redactText } from './recording';

function pageElements() {
  const form = document.querySelector('form');
  const status = document.getElementById('status');
  const title = document.getElementById('title');
  const requests = document.getElementById('requests');
  const events = document.getElementById('events');
  const download = document.getElementById('download');
  const runButton = document.getElementById('run');
  const endpoint = document.getElementById('endpoint');
  if (
    !(form instanceof HTMLFormElement) ||
    !status ||
    !title ||
    !requests ||
    !events ||
    !endpoint ||
    !(download instanceof HTMLButtonElement) ||
    !(runButton instanceof HTMLButtonElement)
  )
    throw new Error('The spike page is missing its form or output.');
  return { form, status, title, requests, events, download, endpoint, runButton };
}

const { form, status, title, requests, events, download, endpoint, runButton } = pageElements();

let recordings: Recording[] = [];
let metadata: RecordingMetadata | undefined;
let recordingKey = '';

function outputElement(id: string) {
  const output = document.getElementById(id);
  if (!output) throw new Error(`The spike page is missing ${id}.`);
  return output;
}

const turnText = [outputElement('turn-1-text'), outputElement('turn-2-text')];
const turnThinking = [outputElement('turn-1-thinking'), outputElement('turn-2-thinking')];
const finalAnswer = outputElement('final-answer');
const sdk = outputElement('sdk');

function field(name: string): string {
  const input = form.elements.namedItem(name);
  return input instanceof HTMLInputElement || input instanceof HTMLSelectElement
    ? input.value.trim()
    : '';
}

function readSettings(): Settings {
  const checkbox = form.elements.namedItem('thinking');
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
  metadata = {
    provider: settings.provider,
    transport: settings.mode,
    model: settings.model,
    date: new Date().toISOString(),
    origin: location.origin,
  };
  for (const output of [...turnText, ...turnThinking, finalAnswer, sdk]) output.textContent = '';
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
    output: (text: string, thinking: string) => {
      turnText[turn - 1].textContent = redactText(text, key);
      turnThinking[turn - 1].textContent = redactText(thinking, key);
      if (turn === 2) finalAnswer.textContent = redactText(text, key);
    },
    sdk: (text: string) => {
      sdk.textContent += `Turn ${turn}\n${redactText(text, key)}\n\n`;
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
runButton.addEventListener('click', () => {
  void run();
});
download.addEventListener('click', () => {
  if (!metadata) return;
  const blob = new Blob([redact({ ...metadata, exchanges: recordings }, recordingKey)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = recordingFilename(metadata, recordingKey);
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
