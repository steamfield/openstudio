/** Semantic HTML for account forms, with escaped text and accessible field refusals. */
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AccountsDeps } from '../accounts/deps';

/** A refusal attached to a field, or to the form when no field can correct it. */
export interface FormIssue {
  field?: string;
  message: string;
}

/** Escapes text for HTML content and quoted attributes. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

/** Form values and a refusal to show alongside them. */
export interface FormState {
  values?: Record<string, string>;
  issue?: FormIssue;
  status?: ContentfulStatusCode;
}

/** Renders one labeled input, preserving only non-secret values. */
export function field(
  name: string,
  label: string,
  input: { type: string; autocomplete: string; value?: string },
  issue?: FormIssue,
): string {
  const { type, autocomplete, value = '' } = input;
  const message = issue?.field === name ? issue.message : undefined;
  const described = message ? ` aria-describedby="${name}-error" aria-invalid="true"` : '';
  const inputValue = type === 'password' ? '' : value;
  return `<label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" autocomplete="${autocomplete}" value="${escapeHtml(inputValue)}" required${described}>${message ? `<p id="${name}-error" role="alert">${escapeHtml(message)}</p>` : ''}`;
}

/** Renders a form-wide refusal without duplicating a field's message. */
export function formMessage(issue?: FormIssue): string {
  return issue && !issue.field ? `<p role="alert">${escapeHtml(issue.message)}</p>` : '';
}

/** Sends a complete account page with private caching and a same-origin referrer. */
export function document(
  c: Context,
  deps: AccountsDeps,
  title: string,
  body: { content: string; status?: ContentfulStatusCode },
): Response {
  const { content, status = 200 } = body;
  c.header('Cache-Control', 'no-store');
  c.header('Referrer-Policy', 'same-origin');
  return c.html(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head><body><main><h1>${escapeHtml(title)}</h1>${content}<p>OpenStudio on ${escapeHtml(deps.site.host)}</p></main></body></html>`,
    status,
  );
}
