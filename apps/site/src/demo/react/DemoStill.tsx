/** Existing fallback wrappers. The island root or stage reserves height; stills own their alt text. */
import type { ReactNode } from 'react';
import '../styles/demo-still.css';

export type DemoStillProps = {
  variant?: 'desk' | 'data' | 'demo' | 'publish';
  state?: 'start' | 'end';
  className?: string;
  children?: ReactNode;
  /** React callers can supply chapter stills; Astro serialization is left to phase 3. */
  stills?: Readonly<Record<number, ReactNode>>;
  chapterIndex?: number;
};
const CLASSES = {
  desk: 'desk-still',
  data: 'data-still',
  demo: 'demo-fallback',
  publish: 'publish-fallback',
};
export function DemoStill({
  variant = 'demo',
  state,
  className,
  children,
  stills,
  chapterIndex = 0,
}: DemoStillProps) {
  return (
    <div className={[CLASSES[variant], className].filter(Boolean).join(' ')} data-state={state}>
      {stills?.[chapterIndex] ?? children}
    </div>
  );
}
