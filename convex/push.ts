// Web Push for staff devices.
//
// Safety model:
//  • Feature flag: NOTIFICATIONS_ENABLED (featureFlags.ts) must be true.
//  • Kill switch: nothing is ever sent unless the Convex env var PUSH_ENABLED
//    is exactly "true". With it off, every hook still runs but `send` no-ops.
//  • Opt-in only: a notification reaches a device only if that device created a
//    `pushSubscriptions` row (granted permission + subscribed). Staff with no
//    row — e.g. last season's staff — can never be reached.
//  • Fire-and-forget: callers schedule these actions with scheduler.runAfter(0)
//    so a push failure can never block or alter a dismissal mutation.

import { v } from "convex/values";
import { mutation, action, internalQuery, internalMutation, internalAction } from "./_generated/server";
import { internal, api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { NOTIFICATIONS_ENABLED } from "./featureFlags";

// ── Client-facing: subscribe / unsubscribe ──────────────────────────────────

// Upsert a subscription for a staff device, keyed by endpoint (unique per device).
export const subscribe = mutation({
  args: {
    staffId: v.id("staff"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    userAgent: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", args.endpoint))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        staffId: args.staffId,
        p256dh: args.p256dh,
        auth: args.auth,
        userAgent: args.userAgent,
      });
      return existing._id;
    }
    return await ctx.db.insert("pushSubscriptions", {
      staffId: args.staffId,
      endpoint: args.endpoint,
      p256dh: args.p256dh,
      auth: args.auth,
      userAgent: args.userAgent,
      createdAt: Date.now(),
    });
  },
});

export const unsubscribe = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
  },
});

// Send a test notification to the caller's own device(s). Lets a staff member
// confirm push is working without staging a real pickup event.
export const sendTest = action({
  args: { staffId: v.id("staff") },
  handler: async (ctx, { staffId }): Promise<{ ok: boolean; reason?: string }> => {
    const subs = await ctx.runQuery(internal.push.getSubsForStaff, { staffIds: [staffId] });
    if (subs.length === 0) return { ok: false, reason: "no-subscription" };
    const res = await ctx.runAction(internal.pushSend.send, {
      subs,
      payload: {
        title: "jcamps test",
        body: "Push notifications are working on this device 🎉",
        url: "/",
        tag: "test",
      },
    });
    if ("skipped" in res && res.skipped) return { ok: false, reason: res.reason };
    return { ok: true };
  },
});

// ── Internal: recipient resolution ──────────────────────────────────────────

const ADMIN_ROLES = new Set(["admin", "director", "frontdesk", "dispatcher"]);

// Staff responsible for a camper's bunk: direct assignment OR extraBunks cover.
export const resolveStaffForCamper = internalQuery({
  args: { camperId: v.id("campers") },
  handler: async (ctx, { camperId }) => {
    const camper = await ctx.db.get(camperId);
    if (!camper) return [];
    const bunk = camper.bunk;
    const staff = await ctx.db.query("staff").collect();
    return staff
      .filter((s) => s.isActive !== false)
      .filter((s) => s.bunkAssignment === bunk || (s.extraBunks ?? []).includes(bunk))
      .map((s) => s._id);
  },
});

// Admin-tier staff for operational alerts (exceptions, absences).
export const resolveAdminStaff = internalQuery({
  args: {},
  handler: async (ctx) => {
    const staff = await ctx.db.query("staff").collect();
    return staff
      .filter((s) => s.isActive !== false)
      .filter((s) => {
        const roles = [s.role, ...(s.extraRoles ?? [])];
        return roles.some((r) => ADMIN_ROLES.has(r));
      })
      .map((s) => s._id);
  },
});

// Subscriptions for a set of staff ids (deduped by endpoint).
export const getSubsForStaff = internalQuery({
  args: { staffIds: v.array(v.id("staff")) },
  handler: async (ctx, { staffIds }) => {
    const seen = new Set<string>();
    const out: Array<{ _id: Id<"pushSubscriptions">; endpoint: string; p256dh: string; auth: string }> = [];
    for (const staffId of staffIds) {
      const subs = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_staff", (q) => q.eq("staffId", staffId))
        .collect();
      for (const s of subs) {
        if (seen.has(s.endpoint)) continue;
        seen.add(s.endpoint);
        out.push({ _id: s._id, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth });
      }
    }
    return out;
  },
});

// Remove a dead subscription (called after a 404/410 from the push service).
export const prune = internalMutation({
  args: { id: v.id("pushSubscriptions") },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
  },
});

// The actual sender lives in ./pushSend ("use node") because web-push needs
// the Node runtime, which Convex only allows in a Node-only file.

const ENABLED = () => NOTIFICATIONS_ENABLED && process.env.PUSH_ENABLED === "true";

// ── Internal: fan-out entry points (called from mutation hooks) ─────────────

export const notifyCamperEvent = internalAction({
  args: {
    camperId: v.id("campers"),
    title: v.string(),
    body: v.string(),
    url: v.optional(v.string()),
    tag: v.optional(v.string()),
  },
  handler: async (ctx, { camperId, title, body, url, tag }) => {
    if (!ENABLED()) return; // avoid needless queries while disabled
    const staffIds = await ctx.runQuery(internal.push.resolveStaffForCamper, { camperId });
    if (staffIds.length === 0) return;
    const subs = await ctx.runQuery(internal.push.getSubsForStaff, { staffIds });
    await ctx.runAction(internal.pushSend.send, { subs, payload: { title, body, url, tag } });
  },
});

export const notifyAdmins = internalAction({
  args: {
    title: v.string(),
    body: v.string(),
    url: v.optional(v.string()),
    tag: v.optional(v.string()),
  },
  handler: async (ctx, { title, body, url, tag }) => {
    if (!ENABLED()) return;
    const staffIds = await ctx.runQuery(internal.push.resolveAdminStaff, {});
    if (staffIds.length === 0) return;
    const subs = await ctx.runQuery(internal.push.getSubsForStaff, { staffIds });
    await ctx.runAction(internal.pushSend.send, { subs, payload: { title, body, url, tag } });
  },
});

// Scheduled summary of open, unresolved attendance exceptions (reuses the
// derived exception logic in exceptions.getOpenExceptions). Batched so admins
// get one alert, not one per camper. No-ops while the kill switch is off.
export const exceptionSummary = internalAction({
  args: {},
  handler: async (ctx): Promise<void> => {
    if (!ENABLED()) return;
    const exceptions = await ctx.runQuery(api.exceptions.getOpenExceptions, {});
    const open = exceptions.filter((e) => !e.isResolved).length;
    if (open <= 0) return;
    await ctx.runAction(internal.push.notifyAdmins, {
      title: "Dismissal exceptions",
      body: `${open} open attendance exception${open === 1 ? "" : "s"} need review`,
      url: "/",
      tag: "exception-summary",
    });
  },
});
