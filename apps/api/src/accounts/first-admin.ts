/** Creates the first admin from the operator's settings, so a server can start without a setup code. */

/** The admin to create at start while the server has none. */
export interface FirstAdminSettings {
  email: string;
  workspace: string;
  /** Absent when passwords are off; the admin then signs in with the organization. */
  password?: string;
}
