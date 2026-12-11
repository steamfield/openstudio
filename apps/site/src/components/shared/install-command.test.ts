// @vitest-environment node
/**
 * Two RunOptions on one page, rendered from the real component and wired by
 * install-command.ts: each switches on its own, Copy copies the command on
 * show, and switching clears a failed copy's message. The clipboard is the one thing
 * faked, since the browser owns it. Astro renders the component only in the
 * node environment, so the DOM is a happy-dom Window installed as the globals.
 */
import { within } from '@testing-library/dom';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { Window } from 'happy-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { landingCopy, type RunOption } from '../../landing/copy';
import RunOptions from '../landing/run/RunOptions.astro';
import { watchInstallCopies, wireInstallCommands } from './install-command';

const COMMANDS = [
  'bun install --frozen-lockfile && bun run build',
  'docker run --rm -p 8080:8080 openstudio',
  'npx openstudio',
];

/** One link option then three command options, ids prefixed so two instances never share an id. */
const optionsFor = (prefix: string): RunOption[] => [
  {
    id: `${prefix}-browser`,
    label: 'In the browser',
    action: { kind: 'link', href: '/app/', text: 'studio.steamfield.io/app' },
    note: 'Your charts are saved in this browser.',
  },
  ...COMMANDS.map(
    (command, index): RunOption => ({
      id: `${prefix}-command-${index}`,
      label: `Command ${index + 1}`,
      action: { kind: 'command', command },
      note: `Note ${index + 1}.`,
    }),
  ),
];

let markup = '';
let landingMarkup = '';

beforeAll(async () => {
  const container = await AstroContainer.create();
  const render = (prefix: string) =>
    container.renderToString(RunOptions, { props: { options: optionsFor(prefix) } });
  markup = (await render('first')) + (await render('second'));
  landingMarkup = await container.renderToString(RunOptions, {
    props: { options: [...landingCopy.run, ...optionsFor('other').slice(1)] },
  });
});

let unwire = () => {};

/** Installs a fresh happy-dom window as the browser globals the scripts read. */
function installDom() {
  const window = new Window({ url: 'https://studio.test/' });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('navigator', window.navigator);
  vi.stubGlobal('location', window.location);
  vi.stubGlobal('history', window.history);
  const globals = [
    'HTMLElement',
    'HTMLButtonElement',
    'HTMLDetailsElement',
    'Element',
    'Node',
    'Range',
    'CustomEvent',
    'Event',
    'KeyboardEvent',
    'MutationObserver',
  ] as const;
  for (const name of globals) vi.stubGlobal(name, window[name]);
  vi.stubGlobal('getSelection', () => window.getSelection());
  return window;
}

function mount() {
  installDom();
  document.body.innerHTML = markup;
  unwire = wireInstallCommands(document);
  const [first, second] = [...document.querySelectorAll<HTMLElement>('[data-install-command]')];
  if (!first || !second) throw new Error('Expected two install commands in the rendered markup.');
  return { first, second };
}

const tab = (root: HTMLElement, label: string) => within(root).getByRole('tab', { name: label });

/** The one panel on show; the others are hidden. */
const shownPanel = (root: HTMLElement) => within(root).getByRole('tabpanel');

/** The text of the panel on show, line by line: its link or its prompt, command and Copy, then its note. */
const shown = (root: HTMLElement) =>
  within(shownPanel(root))
    .getAllByText(/\S/)
    .map((text) => text.textContent?.trim());

const copyButton = (root: HTMLElement) =>
  within(shownPanel(root)).getByRole('button', { name: 'Copy command' });

function stubClipboard(writeText: (text: string) => Promise<void>) {
  const fake = vi.fn(writeText);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: fake }, configurable: true });
  return fake;
}

afterEach(() => {
  unwire();
  vi.unstubAllGlobals();
});

describe('RunOptions', () => {
  it('switches each set of options on its own', () => {
    const { first, second } = mount();
    const browser = ['studio.steamfield.io/app', 'Your charts are saved in this browser.'];
    expect([shown(first), shown(second)]).toEqual([browser, browser]);
    tab(first, 'Command 3').click();
    expect(tab(first, 'Command 3').getAttribute('aria-selected')).toBe('true');
    expect([shown(first), shown(second)]).toEqual([['$', COMMANDS[2], 'Copy', 'Note 3.'], browser]);
  });

  it('gives only command options a copy status line', () => {
    const { first } = mount();
    const panels = within(first).getAllByRole('tabpanel', { hidden: true });
    expect(
      panels.map((panel) => within(panel).queryAllByRole('status', { hidden: true }).length),
    ).toEqual([0, 1, 1, 1]);
  });

  it('copies the command on show', async () => {
    const { first } = mount();
    const writeText = stubClipboard(async () => {});
    tab(first, 'Command 2').click();
    copyButton(first).click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenCalledWith(COMMANDS[1]);
  });

  it('reports the Git clone command only after a successful copy', async () => {
    installDom();
    const run = document.body;
    run.innerHTML = landingMarkup;
    unwire = wireInstallCommands(document);
    const sent: unknown[] = [];
    watchInstallCopies(document, (props) => sent.push(props));

    stubClipboard(async () => {
      throw new Error('Clipboard blocked');
    });
    document.execCommand = () => false;
    tab(run, 'On your host').click();
    copyButton(run).click();
    const status = within(shownPanel(run)).getByRole('status');
    await vi.waitFor(() =>
      expect(status.textContent).toBe(
        'Copy failed. The command is selected; press Cmd+C or Ctrl+C.',
      ),
    );
    expect(sent).toEqual([]);

    stubClipboard(async () => {});
    tab(run, 'Command 2').click();
    copyButton(run).click();
    await vi.waitFor(() =>
      expect(within(shownPanel(run)).getByRole('status').textContent).toBe('Copied to clipboard.'),
    );
    expect(sent).toEqual([]);

    const clipboard = Promise.withResolvers<void>();
    stubClipboard(() => clipboard.promise);
    tab(run, 'On your host').click();
    copyButton(run).click();
    expect(sent).toEqual([]);
    clipboard.resolve();
    await vi.waitFor(() => expect(sent).toEqual([{ method: 'git_clone', section: 'run_options' }]));
  });

  it("clears a failed copy's message when the reader switches managers", async () => {
    const { first } = mount();
    stubClipboard(async () => {
      throw new Error('Clipboard blocked');
    });
    // The library falls back to execCommand, which happy-dom lacks; make it fail too.
    document.execCommand = () => false;
    tab(first, 'Command 1').click();
    copyButton(first).click();
    const failed = within(shownPanel(first)).getByRole('status');
    await vi.waitFor(() =>
      expect(failed.textContent).toBe(
        'Copy failed. The command is selected; press Cmd+C or Ctrl+C.',
      ),
    );
    tab(first, 'Command 2').click();
    expect(failed.textContent).toBe('');
  });
});
