/** Defines theme resource identifiers shared by HTTP clients and schemas. */

/** Theme resource ids contain one to 100 lowercase letters, digits or hyphens. */
export const THEME_ID_PATTERN = /^[a-z0-9-]{1,100}$/;

/** Asset ids are lowercase hex SHA-256 content hashes. */
export const THEME_ASSET_ID_PATTERN = /^[a-f0-9]{64}$/;
