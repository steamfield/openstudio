/** Shows a newly created agent token only until the member returns to the list. */
import { useState } from 'react';
import { Button, CodeBlock, Field, Notice } from '../../ui';

/** Displays the secret and its Claude Code command with clipboard feedback. */
export function TokenCreated({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      setFailed(false);
    } catch (cause) {
      console.error('Could not copy the agent token.', cause);
      setFailed(true);
    }
  }
  const command = `claude mcp add --transport http openstudio ${location.origin}/mcp --header "Authorization: Bearer ${token}"`;
  return (
    <>
      <Field label="Token" layout="stack">
        <input
          aria-label="Token"
          readOnly
          value={token}
          className="type-data h-control w-full min-w-0 rounded-xs border border-line-control bg-canvas px-2 text-ink focus-visible:focus-ring"
        />
      </Field>
      <div>
        <Button onPress={() => void copy()}>{copied ? 'Copied token' : 'Copy token'}</Button>
      </div>
      {failed && (
        <Notice tone="danger" title="Could not copy the token. Select it and copy it again." />
      )}
      <CodeBlock title="Connect Claude Code" code={command} />
      <p className="type-caption text-muted">This is the only time the token is shown.</p>
    </>
  );
}
