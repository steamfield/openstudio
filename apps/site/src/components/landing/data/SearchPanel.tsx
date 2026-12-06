/**
 * The data demo's Search tab: the editor's public-data search as a field and a
 * link into the editor's find screen (`#/new/find?q=`), plus the editor's own
 * example searches as links. Nothing is searched here; the editor sends the
 * query to OpenData when it opens. The links are plain links, so the pointer
 * player never follows one during playback, and readers without JavaScript
 * see this panel under the Paste one, since they can't switch tabs.
 */
import { useId } from 'react';
import { DATA_EXAMPLE_SEARCHES, dataCopy, findDataUrl } from '../../../landing/data';

/** The editor's own cap on a find query (FIND_QUERY_LIMIT in apps/web/src/app/routes.ts). */
const FIND_QUERY_LIMIT = 500;

export type SearchPanelProps = {
  id: string;
  labelledBy: string;
  hidden: boolean;
  query: string;
  onQuery: (query: string) => void;
};

/** The Search tab's panel. */
export function SearchPanel({ id, labelledBy, hidden, query, onQuery }: SearchPanelProps) {
  const fieldId = useId();
  return (
    <div
      id={id}
      role="tabpanel"
      aria-labelledby={labelledBy}
      // Not the hidden attribute: data.css hides it only where scripts run, so readers
      // without JavaScript, who can't switch tabs, still get the links.
      data-tab-hidden={hidden ? '' : undefined}
      className="data-search"
    >
      <p className="data-text">{dataCopy.searchText}</p>
      <form
        aria-label={dataCopy.searchLabel}
        className="data-search-form"
        onSubmit={(event) => {
          event.preventDefault();
          window.location.assign(findDataUrl(query));
        }}
      >
        <label className="data-label" htmlFor={fieldId}>
          {dataCopy.searchLabel}
        </label>
        <div className="data-search-row">
          <input
            id={fieldId}
            type="text"
            className="data-field"
            maxLength={FIND_QUERY_LIMIT}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
          <a className="btn" href={findDataUrl(query)}>
            {dataCopy.searchAction}
          </a>
        </div>
      </form>
      <h3 className="data-label">{dataCopy.examplesHeading}</h3>
      <ul className="data-examples">
        {DATA_EXAMPLE_SEARCHES.map((example) => (
          <li key={example}>
            <a className="data-example" href={findDataUrl(example)} title={example}>
              <span className="truncate">{example}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="data-note">{dataCopy.searchNote}</p>
    </div>
  );
}
