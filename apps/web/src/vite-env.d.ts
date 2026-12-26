/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** OpenData's API base URL; the production API when unset. */
  readonly VITE_OPENDATA_API_URL?: string;
  /** The marketing site's URL; set only by the hosted deploy build, unset where `/` is the editor. */
  readonly VITE_STUDIO_SITE_URL?: string;
}
