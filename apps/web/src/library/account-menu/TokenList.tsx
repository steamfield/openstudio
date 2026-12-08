/** Lists public agent-token metadata without retaining token secrets. */
import type { AgentTokenInfo } from '../../accounts/api';
import { Button } from '../../ui';
import { editedLabel } from '../library-list';

const EXPIRY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

/** Shows the member's tokens and their individual revoke actions. */
export function TokenList({
  tokens,
  pending,
  onRevoke,
}: {
  tokens: AgentTokenInfo[];
  pending: boolean;
  onRevoke(id: string): void;
}) {
  if (!tokens.length) return <p>No agent tokens yet.</p>;
  const now = Date.now();
  return (
    <ul aria-label="Agent tokens" className="divide-y divide-line border-y border-line">
      {tokens.map((token) => (
        <li key={token.id} className="flex items-start justify-between gap-3 py-3">
          <div className="grid min-w-0 gap-1 wrap-anywhere">
            <p className="type-body-strong text-ink">{token.name}</p>
            <p className="type-caption text-muted">
              {editedLabel(token.createdAt, now).replace('Edited', 'Created')}
            </p>
            <p className="type-caption text-muted">
              {token.lastUsedAt === null
                ? 'Never used'
                : editedLabel(token.lastUsedAt, now).replace('Edited', 'Last used')}
            </p>
            <p className="type-caption text-muted">
              {token.expiresAt === null ? 'No expiry' : `Expires ${EXPIRY.format(token.expiresAt)}`}
            </p>
          </div>
          <Button variant="text" isDisabled={pending} onPress={() => onRevoke(token.id)}>
            Revoke
          </Button>
        </li>
      ))}
    </ul>
  );
}
