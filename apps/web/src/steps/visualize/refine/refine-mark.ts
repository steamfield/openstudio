/** Row marking shared by color controls and canvas selection. */
import { createContext } from 'react';

/** The series whose color row the canvas selection marks. @throws Never. */
export const RefineRowMarkContext = createContext<string | null>(null);
