import { onTestFinished } from 'vitest';
import { page } from 'vitest/browser';

/** Checked radio labels, without consecutive repeats, through the observation's lifetime. */
export function recordChecked(): string[] {
  const read = () =>
    page
      .getByRole('radio')
      .elements()
      .filter((radio) => radio instanceof HTMLInputElement && radio.checked)
      .map((radio) => radio.parentElement?.textContent ?? '')[0] ?? '';
  const seen = [read()];
  const observer = new MutationObserver(() => {
    const now = read();
    if (now !== seen.at(-1)) seen.push(now);
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true });
  onTestFinished(() => observer.disconnect());
  return seen;
}
