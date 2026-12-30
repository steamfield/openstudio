/**
 * Verifies how a markdown reply reads: `ReplyText` rendered alone in the panel's type and width.
 * The conversation's wiring of a streamed reply into this component is
 * the `conversation-*.browser.test.tsx` files'.
 */
import '@opendata-ai/openchart-core/styles.css';
import '../styles/app.css';
import { afterEach, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { DEFAULT_PANEL_WIDTH } from '../editor/state/browser-settings';
import { tokenColor } from '../test/token-color';
import { ReplyText } from './ReplyText';

afterEach(cleanup);

/**
 * Renders model prose as a settled reply inside the assistant panel's default width, with the
 * conversation's padding and the reply article around it, and waits for React to commit it.
 */
async function reply(text: string) {
  const view = await render(
    <div className="p-3" style={{ width: DEFAULT_PANEL_WIDTH }}>
      <article aria-label="Assistant reply" className="flex flex-col gap-2">
        <ReplyText text={text} />
      </article>
    </div>,
  );
  const answer = view.getByRole('article', { name: 'Assistant reply', exact: true });
  // Production React commits after `render` returns, so wait for the reply before reading it.
  await expect.element(answer).toBeInTheDocument();
  return answer;
}

/** Normalizes layout whitespace for exact assertions on a reply's complete text. */
function visibleText(element: Element) {
  return element.textContent?.replace(/\s+/g, ' ').trim();
}

/** Reads previews relative to their visible code value, including their placement and size. */
function previews(code: Element) {
  return Array.from(code.children).map((swatch) => ({
    background: getComputedStyle(swatch).backgroundColor,
    hidden: swatch.getAttribute('aria-hidden'),
    width: swatch.getBoundingClientRect().width,
    height: swatch.getBoundingClientRect().height,
    followingText: swatch.nextSibling?.textContent,
  }));
}

it('formats a paragraph, bold, a complete bulleted list, inline code and a fenced block', async () => {
  const answer = await reply(
    'A **bold** paragraph with `value`.\n\n- First\n- Second\n\n```js\nconst total = 3;\n```',
  );
  expect(visibleText(answer.element())).toBe(
    'A bold paragraph with value. First Second const total = 3;',
  );
  await expect
    .element(answer.getByRole('paragraph'))
    .toHaveTextContent('A bold paragraph with value.');
  await expect.element(answer.getByRole('strong')).toHaveTextContent('bold');
  expect(
    answer
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['First', 'Second']);
  expect(
    answer
      .getByRole('code')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['value', 'const total = 3;\n']);
  await expect
    .element(answer.getByRole('group', { name: 'Code block', exact: true }))
    .toHaveTextContent('const total = 3;');
});

it('previews complete inline hex colors and preserves their written values', async () => {
  const colors = [
    ['#fff', 'rgb(255, 255, 255)'],
    ['#ffff', 'rgb(255, 255, 255)'],
    ['#0f766e', 'rgb(15, 118, 110)'],
    ['#0f766e80', 'rgba(15, 118, 110, 0.5)'],
    ['#FFF', 'rgb(255, 255, 255)'],
    ['#0F766E', 'rgb(15, 118, 110)'],
  ];
  const answer = await reply(colors.map(([color]) => `\`${color}\``).join(' '));
  expect(visibleText(answer.element())).toBe(colors.map(([color]) => color).join(' '));
  for (const [color, background] of colors) {
    const code = answer.getByText(color, { exact: true });
    expect(previews(code.element())).toEqual([
      { background, hidden: 'true', width: 12, height: 12, followingText: color },
    ]);
  }
});

it('keeps prose colors and malformed inline colors free of swatches', async () => {
  const values = ['#12', '#ggg', '#12345', 'color: #fff'];
  const answer = await reply(`#123\n\n${values.map((value) => `\`${value}\``).join(' ')}`);
  expect(visibleText(answer.element())).toBe('#123 #12 #ggg #12345 color: #fff');
  expect(
    answer
      .getByRole('code')
      .elements()
      .map((code) => ({ text: code.textContent, previews: previews(code) })),
  ).toEqual(values.map((text) => ({ text, previews: [] })));
  expect(previews(answer.getByText('#123', { exact: true }).element())).toEqual([]);
});

it('shows raw HTML as complete literal text without creating script or image elements', async () => {
  const text = '<script>alert(1)</script>\n<img src=x onerror=alert(1)>';
  const answer = await reply(text);
  expect(Array.from(answer.element().getElementsByTagName('script'))).toEqual([]);
  expect(visibleText(answer.element())).toBe(text.replace('\n', ' '));
  expect(Array.from(answer.element().getElementsByTagName('img'))).toEqual([]);
});

it('opens safe links in a new tab, makes javascript and data links inert and drops images', async () => {
  const answer = await reply(
    '[Docs](https://example.com/docs) [x](javascript:alert(1)) [data](data:text/html,hello) ![Chart](https://example.com/chart.png)',
  );
  expect(visibleText(answer.element())).toBe('Docs x data');
  const link = answer.getByRole('link', { name: 'Docs', exact: true });
  expect(link.element().getAttribute('href')).toBe('https://example.com/docs');
  expect(link.element().getAttribute('target')).toBe('_blank');
  expect(link.element().getAttribute('rel')).toBe('noopener noreferrer');
  for (const label of ['x', 'data']) {
    await expect.element(answer.getByText(label, { exact: true })).not.toHaveAttribute('href');
    await expect
      .element(answer.getByRole('link', { name: label, exact: true }))
      .not.toBeInTheDocument();
  }
  expect(Array.from(answer.element().getElementsByTagName('img'))).toEqual([]);
});

it('keeps unclosed bold literal and an unclosed fence readable', async () => {
  const answer = await reply('An **unfinished reply\n\n```\nopen code');
  expect(visibleText(answer.element())).toBe('An **unfinished reply open code');
  await expect.element(answer.getByRole('strong')).not.toBeInTheDocument();
  await expect
    .element(answer.getByRole('group', { name: 'Code block', exact: true }))
    .toHaveTextContent('open code');
});

it('sets every heading level as strong body text without a heading role', async () => {
  const values = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'];
  const answer = await reply(
    values.map((text, index) => `${'#'.repeat(index + 1)} ${text}`).join('\n\n'),
  );
  expect(visibleText(answer.element())).toBe(values.join(' '));
  expect(
    answer
      .getByRole('strong')
      .elements()
      .map((strong) => ({
        text: strong.textContent,
        weight: getComputedStyle(strong).fontWeight,
        size: getComputedStyle(strong).fontSize,
      })),
  ).toEqual(values.map((text) => ({ text, weight: '600', size: '13px' })));
  await expect.element(answer.getByRole('heading')).not.toBeInTheDocument();
});

it('renders an empty reply without any text or content', async () => {
  const answer = await reply('');
  expect(visibleText(answer.element())).toBe('');
  expect(Array.from(answer.element().children)).toEqual([]);
});

it('keeps a fenced hex color plain without an inline swatch', async () => {
  const answer = await reply('```\n#fff\n```');
  expect(visibleText(answer.element())).toBe('#fff');
  const block = answer.getByRole('group', { name: 'Code block', exact: true });
  await expect.element(block).toHaveTextContent('#fff');
  expect(previews(block.getByRole('code').element())).toEqual([]);
});

it('renders CRLF list items and a fenced code block', async () => {
  const answer = await reply('- First\r\n- Second\r\n\r\n```\r\ncode\r\n```');
  expect(visibleText(answer.element())).toBe('First Second code');
  expect(
    answer
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['First', 'Second']);
  await expect
    .element(answer.getByRole('group', { name: 'Code block', exact: true }))
    .toHaveTextContent('code');
});

it('renders a markdown table with headers and keeps wide columns inside the reply', async () => {
  const answer = await reply(
    '| energy_source | generation_twh | share_of_total_pct |\n|---|---:|---:|\n| Natural Gas | 1869.9 | 42.6 |\n| **Coal** | 652.16 | 14.9 |',
  );
  const table = answer.getByRole('table');
  await expect.element(table).toBeVisible();
  expect(
    table
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['energy_source', 'generation_twh', 'share_of_total_pct']);
  expect(
    table
      .getByRole('cell')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Natural Gas', '1869.9', '42.6', 'Coal', '652.16', '14.9']);
  await expect.element(table.getByRole('strong')).toHaveTextContent('Coal');
  expect(getComputedStyle(table.getByRole('cell', { name: '42.6' }).element()).textAlign).toBe(
    'right',
  );
  const frame = answer.getByRole('group', { name: 'Reply table' }).element();
  expect(frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
  expect(answer.element().scrollWidth).toBe(answer.element().clientWidth);
  expect(frame.tabIndex).toBe(0);
  frame.focus();
  await userEvent.keyboard('{ArrowRight}');
  await expect.poll(() => frame.scrollLeft).toBeGreaterThan(0);
});

it('sets emphasis in italic, numbers ordered lists and rules block quotes', async () => {
  const answer = await reply('*Emphasis*\n\n1. First\n2. Second\n\n> Quoted text');
  expect(visibleText(answer.element())).toBe('Emphasis First Second Quoted text');
  const emphasis = answer.getByRole('emphasis');
  await expect.element(emphasis).toHaveTextContent('Emphasis');
  expect(getComputedStyle(emphasis.element()).fontStyle).toBe('italic');
  expect(
    answer
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['First', 'Second']);
  expect(getComputedStyle(answer.getByRole('list').element()).listStyleType).toBe('decimal');
  const quote = answer.getByRole('blockquote');
  await expect.element(quote).toHaveTextContent('Quoted text');
  expect(getComputedStyle(quote.element()).borderLeftWidth).toBe('1px');
});

it('scrolls long fenced code inside its frame without widening the conversation', async () => {
  const text = 'x'.repeat(2000);
  const answer = await reply(`\`\`\`\n${text}\n\`\`\``);
  expect(visibleText(answer.element())).toBe(text);
  const block = answer.getByRole('group', { name: 'Code block', exact: true }).element();
  expect(block.scrollWidth).toBeGreaterThan(block.clientWidth);
  expect(answer.element().scrollWidth).toBe(answer.element().clientWidth);
});

it('highlights tagged reply code while untagged and text fences keep every character in ink', async () => {
  const sql = "SELECT State FROM rents WHERE State = 'Illinois'";
  const answer = await reply(
    `\`\`\`sql\n${sql}\n\`\`\`\n\n\`\`\`\n${sql}\n\`\`\`\n\n\`\`\`text\n${sql}\n\`\`\``,
  );
  const blocks = answer.getByRole('group', { name: 'Code block', exact: true });
  expect(blocks.elements().map((block) => block.textContent)).toEqual([
    `${sql}\n`,
    `${sql}\n`,
    `${sql}\n`,
  ]);

  expect(getComputedStyle(blocks.nth(0).getByText('SELECT', { exact: true }).element()).color).toBe(
    tokenColor('syntax-keyword'),
  );
  expect(
    getComputedStyle(blocks.nth(0).getByText("'Illinois'", { exact: true }).element()).color,
  ).toBe(tokenColor('syntax-string'));
  for (const block of blocks.elements().slice(1)) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const characters = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.parentElement) throw new Error('Code text has no element.');
      const color = getComputedStyle(node.parentElement).color;
      characters.push(...Array.from(node.textContent ?? '', (text) => ({ text, color })));
    }
    expect(characters).toEqual(
      Array.from(`${sql}\n`, (text) => ({ text, color: tokenColor('ink') })),
    );
  }
});

it('highlights JavaScript and CSS reply code with color only', async () => {
  const javascript = '// Comment\nfunction label(value) { return "rent"; }\nlabel(2);';
  const css = '/* Comment */\narticle { color: inherit; opacity: 0.5; }';
  const answer = await reply(
    `\`\`\`javascript\n${javascript}\n\`\`\`\n\n\`\`\`css\n${css}\n\`\`\``,
  );
  const blocks = answer.getByRole('group', { name: 'Code block', exact: true });
  expect(blocks.elements().map((block) => block.textContent)).toEqual([
    `${javascript}\n`,
    `${css}\n`,
  ]);
  const script = blocks.nth(0);
  const sheet = blocks.nth(1);
  const samples: [typeof script, string, string][] = [
    [script, 'function', 'syntax-keyword'],
    [script, 'label', 'ink'],
    [script, '"rent"', 'syntax-string'],
    [script, '2', 'syntax-literal'],
    [script, '// Comment', 'muted'],
    [sheet, 'article', 'ink'],
    [sheet, 'color', 'ink'],
    [sheet, '0.5', 'syntax-literal'],
    [sheet, '/* Comment */', 'muted'],
  ];
  for (const [block, text, token] of samples) {
    const element = block.getByText(text, { exact: true }).first().element();
    const style = getComputedStyle(element);
    expect({ color: style.color, weight: style.fontWeight, style: style.fontStyle }).toEqual({
      color: tokenColor(token),
      weight: '400',
      style: 'normal',
    });
  }
});

it('highlights an alias and an uppercase language tag', async () => {
  const answer = await reply("```js\nconst total = 3;\n```\n\n```SQL\nSELECT 'Texas'\n```");
  const blocks = answer.getByRole('group', { name: 'Code block', exact: true });
  expect(blocks.elements().map((block) => block.textContent)).toEqual([
    'const total = 3;\n',
    "SELECT 'Texas'\n",
  ]);
  for (const [index, keyword] of ['const', 'SELECT'].entries()) {
    const element = blocks.nth(index).getByText(keyword, { exact: true }).element();
    expect(getComputedStyle(element).color).toBe(tokenColor('syntax-keyword'));
  }
});
