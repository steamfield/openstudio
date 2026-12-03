/** The library's link to the marketing site, shown only in builds that have one. */

/**
 * Links to the site that describes OpenStudio. The hosted deploy sets `VITE_STUDIO_SITE_URL`;
 * local mode and self-hosted static builds leave it unset, because there `/` is the editor itself.
 * Read at render time so the link follows the build's value, and opens in the same tab.
 */
export function AboutLink() {
  const siteUrl = import.meta.env.VITE_STUDIO_SITE_URL;
  if (!siteUrl) return null;
  return (
    <a
      href={siteUrl}
      className="type-body text-ink-2 no-underline hover:text-accent hover:underline focus-visible:focus-ring"
    >
      About OpenStudio
    </a>
  );
}
