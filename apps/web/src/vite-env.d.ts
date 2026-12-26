/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The hosted deploy's project key for counting chart links. */
  readonly VITE_POSTHOG_KEY?: string;
  /** PostHog's capture host, defaulting to US cloud. */
  readonly VITE_POSTHOG_HOST?: string;
  /** OpenData's API base URL; the production API when unset. */
  readonly VITE_OPENDATA_API_URL?: string;
  /** The marketing site's URL; set only by the hosted deploy build, unset where `/` is the editor. */
  readonly VITE_STUDIO_SITE_URL?: string;
}
