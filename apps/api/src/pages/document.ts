/** Semantic HTML for account forms, with escaped text and accessible field refusals. */
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { PAGE_CSS } from './styles';

/** A refusal attached to a field, or to the form when no field can correct it. */
export interface FormIssue {
  field?: string;
  title?: string;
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
  retryAfterSeconds?: number;
}

/**
 * Renders one labeled input, preserving only non-secret values. `describedBy` is the id of text
 * elsewhere on the page that is read out with the field.
 */
export function field(
  name: string,
  label: string,
  input: {
    type: string;
    autocomplete: string;
    value?: string;
    help?: string;
    describedBy?: string;
  },
  issue?: FormIssue,
): string {
  const { type, autocomplete, value = '' } = input;
  const message = issue?.field === name ? issue.message : undefined;
  const ids = [
    input.describedBy,
    input.help ? `${name}-help` : '',
    message ? `${name}-error` : '',
  ].filter(Boolean);
  const described = `${ids.length ? ` aria-describedby="${ids.join(' ')}"` : ''}${message ? ' aria-invalid="true"' : ''}`;
  const inputValue = type === 'password' ? '' : value;
  return `<div class="field"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" autocomplete="${autocomplete}" value="${escapeHtml(inputValue)}"${name === 'code' ? ' spellcheck="false"' : ''} required${described}>${message ? `<p class="error" id="${name}-error" role="alert">${escapeHtml(message)}</p>` : ''}${input.help ? `<p class="help" id="${name}-help">${input.help}</p>` : ''}</div>`;
}

/** Renders a form-wide refusal without duplicating a field's message. */
export function formMessage(issue?: FormIssue): string {
  if (!issue || issue.field) return '';
  const warning =
    '<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M236.8,188.09,149.35,36.22h0a24.76,24.76,0,0,0-42.7,0L19.2,188.09a23.51,23.51,0,0,0,0,23.72A24.35,24.35,0,0,0,40.55,224h174.9a24.35,24.35,0,0,0,21.33-12.19A23.51,23.51,0,0,0,236.8,188.09ZM222.93,203.8a8.5,8.5,0,0,1-7.48,4.2H40.55a8.5,8.5,0,0,1-7.48-4.2,7.59,7.59,0,0,1,0-7.72L120.52,44.21a8.75,8.75,0,0,1,15,0l87.45,151.87A7.59,7.59,0,0,1,222.93,203.8ZM120,144V104a8,8,0,0,1,16,0v40a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,180Z"/></svg>';
  return `<div class="notice notice-danger" role="alert"><p class="notice-title">${warning}${escapeHtml(issue.title ?? issue.message)}</p>${issue.title ? `<p>${escapeHtml(issue.message)}</p>` : ''}</div>`;
}

/** Sends a complete account page with private caching and a same-origin referrer. */
export function document(
  c: Context,
  title: string,
  body: { content: string; status?: ContentfulStatusCode },
): Response {
  const { content, status = 200 } = body;
  c.header('Cache-Control', 'no-store');
  c.header('Referrer-Policy', 'same-origin');
  return c.html(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>${PAGE_CSS}</style></head><body><header><span class="brand"><svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 0h12v2H4zM14 2h2v10h-2z"/><path fill="var(--brand-bar)" d="M0 4h5v5H0z"/><circle fill="var(--brand-point)" cx="9.5" cy="6.5" r="2.5"/><path fill="var(--brand-arc)" d="M0 11a5 5 0 0 1 5 5H0z"/><path fill="var(--brand-area)" d="M7 16l5-5v5z"/></svg>OpenStudio</span></header><main><h1>${escapeHtml(title)}</h1>${content}</main></body></html>`,
    status,
  );
}
