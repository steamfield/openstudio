/** The assistant panel's way back to a dataset for a draft that still has no data. */
import { Button } from '../ui';

/** Stands in for ordinary chat. A viewer sees the waiting state without its action. */
export function DatasetChoice({ href }: { href: string | null }) {
  return (
    <div className="grid justify-items-start gap-3 p-4">
      <p className="type-body text-ink-2">This chart is waiting for data.</p>
      {href && <Button href={href}>Search public data</Button>}
    </div>
  );
}
