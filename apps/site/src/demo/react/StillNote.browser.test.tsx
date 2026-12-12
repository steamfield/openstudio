/**
 * The "this is a still" line in each state an island gives it. Whether the
 * line shows is demo.css's job (checked in the browser tests); here the state
 * and words the server and the island render.
 */
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { LIVE_UNAVAILABLE_TEXT, NO_SCRIPT_TEXT, StillNote } from './StillNote';

describe('StillNote', () => {
  it('says the chart needs JavaScript while the live chart has not failed', async () => {
    await render(<StillNote failed={false} />);
    await expect
      .element(page.getByText(NO_SCRIPT_TEXT))
      .toHaveAttribute('data-still-note', 'no-script');
    await expect.element(page.getByText(LIVE_UNAVAILABLE_TEXT)).not.toBeInTheDocument();
  });

  it('says the live chart did not load once it failed', async () => {
    await render(<StillNote failed />);
    await expect
      .element(page.getByText(LIVE_UNAVAILABLE_TEXT))
      .toHaveAttribute('data-still-note', 'failed');
    await expect.element(page.getByText(NO_SCRIPT_TEXT)).not.toBeInTheDocument();
  });

  it("keeps an island's own class beside the shared one", async () => {
    await render(<StillNote failed={false} className="edit-still-note" />);
    await expect
      .element(page.getByText(NO_SCRIPT_TEXT))
      .toHaveAttribute('class', 'still-note edit-still-note');
  });
});
