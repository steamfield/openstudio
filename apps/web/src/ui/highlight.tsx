/** Explicit, shared syntax highlighting for copyable snippets and markdown fences. */
import { toJsxRuntime } from 'hast-util-to-jsx-runtime';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import sql from 'highlight.js/lib/languages/sql';
import xml from 'highlight.js/lib/languages/xml';
import { createLowlight } from 'lowlight';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';

const grammars = { sql, json, xml, javascript, css };
const lowlight = createLowlight();
lowlight.register(grammars);

/** Unknown and unlabelled languages remain the exact original text; never auto-detect. */
export function highlight(code: string, language?: string) {
  const normalized = language?.toLowerCase();
  if (!normalized || !lowlight.registered(normalized)) return code;
  return (
    <span className="syntax-highlight">
      {toJsxRuntime(lowlight.highlight(normalized, code), { Fragment, jsx, jsxs })}
    </span>
  );
}
