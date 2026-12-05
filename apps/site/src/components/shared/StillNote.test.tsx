/**
 * The "this is a still" line in each state an island gives it. Whether the
 * line shows is demo.css's job (checked in the browser tests); here the state
 * and words the server and the island render.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LIVE_UNAVAILABLE_TEXT, NO_SCRIPT_TEXT, StillNote } from './StillNote';

describe('StillNote', () => {
  it('says the chart needs JavaScript while the live chart has not failed', () => {
    render(<StillNote failed={false} />);
    expect(screen.getByText(NO_SCRIPT_TEXT)).toHaveAttribute('data-still-note', 'no-script');
    expect(screen.queryByText(LIVE_UNAVAILABLE_TEXT)).toBeNull();
  });

  it('says the live chart did not load once it failed', () => {
    render(<StillNote failed />);
    expect(screen.getByText(LIVE_UNAVAILABLE_TEXT)).toHaveAttribute('data-still-note', 'failed');
    expect(screen.queryByText(NO_SCRIPT_TEXT)).toBeNull();
  });

  it("keeps an island's own class beside the shared one", () => {
    render(<StillNote failed={false} className="edit-still-note" />);
    expect(screen.getByText(NO_SCRIPT_TEXT)).toHaveAttribute('class', 'still-note edit-still-note');
  });
});
