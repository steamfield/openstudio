/** One aligned setup row, with its state read alongside its title. */
import type { ReactNode } from 'react';
import { Icon } from '../ui';

export function SetupStep({
  number,
  title,
  state,
  status,
  action,
  children,
}: {
  number: number;
  title: string;
  state: 'done' | 'current step' | 'not started';
  status?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-start gap-2">
      <span aria-hidden="true" className="flex h-control w-icon shrink-0 items-center text-ink">
        {state === 'done' ? (
          <Icon name="check-circle" />
        ) : (
          <span
            className={`type-caption flex size-icon items-center justify-center border ${state === 'current step' ? 'border-line-strong text-ink' : 'border-line text-muted'}`}
          >
            {number}
          </span>
        )}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex min-h-control min-w-0 items-center gap-2">
          <h3
            className={`type-body-strong shrink-0 ${state === 'not started' ? 'text-muted' : 'text-ink'}`}
          >
            {title}
            <span className="sr-only">, {state}, </span>
          </h3>
          {status && (
            <p className="type-caption min-w-0 truncate text-muted" title={status}>
              {status}
            </p>
          )}
          {action && <div className="ml-auto shrink-0">{action}</div>}
        </div>
        {children}
      </div>
    </li>
  );
}
