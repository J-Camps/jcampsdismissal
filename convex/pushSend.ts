"use node";
// The web-push sender. Isolated in a Node-runtime file because the web-push
// library relies on Node crypto/https, which the default Convex runtime lacks.

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import * as webpush from "web-push";
import { NOTIFICATIONS_ENABLED } from "./featureFlags";

export const send = internalAction({
  args: {
    subs: v.array(
      v.object({
        _id: v.id("pushSubscriptions"),
        endpoint: v.string(),
        p256dh: v.string(),
        auth: v.string(),
      }),
    ),
    payload: v.object({
      title: v.string(),
      body: v.string(),
      url: v.optional(v.string()),
      tag: v.optional(v.string()),
    }),
  },
  handler: async (ctx, { subs, payload }) => {
    // Kill switch — hard stop before any network call.
    if (!NOTIFICATIONS_ENABLED || process.env.PUSH_ENABLED !== "true") return { skipped: true as const, reason: "disabled" };
    if (subs.length === 0) return { skipped: true as const, reason: "no-subscribers" };

    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT ?? "mailto:admin@jcamps.app";
    if (!publicKey || !privateKey) {
      console.error("[push] VAPID keys not configured; skipping send");
      return { skipped: true as const, reason: "no-vapid" };
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);

    const body = JSON.stringify(payload);
    let sent = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
        );
        sent++;
      } catch (err: unknown) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // Subscription expired/gone — prune it so we stop trying.
          await ctx.runMutation(internal.push.prune, { id: s._id });
        } else {
          console.error("[push] send failed", status, err);
        }
      }
    }
    return { skipped: false as const, sent };
  },
});
