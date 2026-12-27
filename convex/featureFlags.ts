// Central feature flags, read by BOTH the app and the Convex backend.
// Changing one needs a frontend deploy and a Convex deploy to take full effect.

/**
 * Staff alerts / push notifications.
 *
 * Off for December School Break Camp: the feature has not been tested enough.
 * While false: no "Enable alerts" button, no notifications queued by attendance
 * or pickup actions, no scheduled summary job, and the sender refuses to send
 * (even if the PUSH_ENABLED environment variable is still "true").
 *
 * Existing device subscriptions and keys are kept. To resume testing, set this
 * to true AND have PUSH_ENABLED="true" on the Convex deployment.
 *
 * Operational in-app indicators (allergy, called-for-pickup, absent, etc.) are
 * NOT part of this feature and are unaffected.
 */
export const NOTIFICATIONS_ENABLED: boolean = false;
