/** Shares whether the visible assistant setup owns the screen's primary action. */
import { createContext } from 'react';

/** The shell owns visibility while the panel reports its setup state. */
export const AssistantDisplayContext = createContext<{
  setupVisible: boolean;
  setSetupVisible(visible: boolean): void;
} | null>(null);
