import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
import { NOTIFICATIONS_ENABLED } from "./featureFlags";

const crons = cronJobs();

// Periodic admin alert for open, unresolved attendance exceptions.
// The action early-returns when PUSH_ENABLED !== "true", so while the kill
// switch is off this is a cheap no-op (an env-var check, no query, no send).
// Not registered at all while the notifications feature flag is off.
if (NOTIFICATIONS_ENABLED) {
  crons.interval(
    "open exception summary",
    { minutes: 20 },
    internal.push.exceptionSummary,
  );
}

export default crons;
