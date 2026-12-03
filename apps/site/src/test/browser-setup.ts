/**
 * Loads what the landing page loads for every island before any browser test
 * mounts one: OpenChart's stylesheet, which pages/index.astro imports once
 * for the page. Without it a live chart lays out as it never would on the
 * page (an auto-height host grows on every draw, the table loses its layout).
 */
import '@opendata-ai/openchart-vanilla/styles.css';
