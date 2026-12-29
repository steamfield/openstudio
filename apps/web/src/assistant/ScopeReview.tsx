/** Shows how a result's scope differs from the chart, and recovery from changed groups. */
import type { DataReview } from './data-review';

export interface ScopeReviewProps {
  review: DataReview;
  /** Puts text in the review composer, or the current request without one. */
  onEdit(text?: string): void;
}

export function ScopeReview(_props: ScopeReviewProps) {
  return null;
}
