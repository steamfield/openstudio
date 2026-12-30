/** Separates the current chart's permission from the default for future public charts. */
import { useState } from 'react';
import { Button, Switch } from '../ui';
import type { RowSharing } from './row-permission';

const labels = {
  off: 'Rows off',
  chart: 'Rows on for this chart',
  public: 'Rows on for public data',
  blocked: 'Rows blocked by workspace',
};

/** Shows the effective permission alongside the disclosure button. */
export function RowStatus({ sharing }: { sharing: RowSharing }) {
  return (
    <span className="type-caption max-w-24 shrink-0 text-ink-2">
      {labels[sharing.state]}
      {sharing.state === 'off' && sharing.send && ' · Sharing once'}
    </span>
  );
}

/** Confirms a suspended permission against the destination visible now. */
export function ConfirmRows({
  sharing,
  disabled,
  confirm,
  decline,
}: {
  sharing: RowSharing;
  disabled: boolean;
  confirm(): void;
  decline(): void;
}) {
  if ((!sharing.ask && !sharing.confirm) || !sharing.destination) return null;
  return (
    <div className="grid gap-1">
      <p className="type-body text-ink wrap-anywhere">
        Share this chart’s current rows with {sharing.destination}?
      </p>
      <div className="flex gap-2">
        <Button isDisabled={disabled} onPress={confirm}>
          Share for this chart
        </Button>
        <Button isDisabled={disabled} onPress={decline}>
          Keep rows off
        </Button>
      </div>
    </div>
  );
}

/** Requires confirmation for the named destination before saving a new default. */
export function PublicDefault({
  sharing,
  disabled,
  change,
}: {
  sharing: RowSharing;
  disabled: boolean;
  change(on: boolean): void;
}) {
  const [confirming, setConfirming] = useState<string>();
  if (!sharing.canDefault) return null;
  const { destination, defaultOn, temporary, local } = sharing;
  return (
    <div className="grid gap-1 border-t border-line pt-2">
      <Switch
        label="Share rows for public OpenData charts"
        value={!!defaultOn}
        isDisabled={disabled || !destination}
        onChange={(on) => (on ? setConfirming(destination) : change(false))}
      />
      {destination && confirming === destination && !defaultOn && (
        <>
          <p className="type-body text-ink wrap-anywhere">
            Share accepted public rows from future charts in this library with {destination}?
          </p>
          <div className="flex gap-2">
            <Button
              isDisabled={disabled}
              onPress={() => {
                setConfirming(undefined);
                change(true);
              }}
            >
              Confirm sharing
            </Button>
            <Button onPress={() => setConfirming(undefined)}>Cancel</Button>
          </div>
        </>
      )}
      <p className="type-caption text-muted">
        Only for new charts in this library on this device. Existing charts and images stay
        unchanged. {local && 'People using this browser profile share this setting. '}
        {temporary
          ? 'This choice lasts until the page closes.'
          : 'In private browsing, this choice lasts until the private session ends.'}
      </p>
    </div>
  );
}
