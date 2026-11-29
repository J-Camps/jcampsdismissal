import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Periodic admin alert for open, unresolved attendance exceptions.
// The action early-returns when PUSH_ENABLED !== "true", so while the kill
// switch is off this is a cheap no-op (an env-var check, no query, no send).
crons.interval(
  "open exception summary",
  { minutes: 20 },
  internal.push.exceptionSummary,
);

export default crons;
