/** Compatibility wrapper for the landing desks; the frame keeps their DOM unchanged. */
import { DemoFrame, type DemoFrameProps } from './DemoFrame';

export type DemoDeskProps = Omit<DemoFrameProps, 'chapters' | 'chapterIndex' | 'onSeek' | 'footer'>;

export function DemoDesk(props: DemoDeskProps) {
  return <DemoFrame {...props} />;
}
