// Master Morning Check-In: "this camper has arrived at camp".
//
// Deliberately separate from bunk attendance (`campers.bunkConfirmed`): nothing
// here ever marks a camper In at their bunk. One row per camper per day; no row
// means not checked in. Rows are date-scoped so yesterday can never look like
// today. Every check-in and correction is also written to attendanceLogs.

import { query, mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { canUseMorningCheckIn } from "./morningCheckInAccess";

const today = () => new Date().toISOString().split("T")[0];

export const getForDate = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    return await ctx.db
      .query("morningCheckIns")
      .withIndex("by_date", (q) => q.eq("date", date))
      .collect();
  },
});

// Before Care "In" also means the camper has arrived at camp. Never replaces a
// check-in already on the list, and never lifts an absent mark.
export async function addBeforeCareArrival(ctx: MutationCtx, camper: Doc<"campers">, staffName: string) {
  if (camper.isActive === false || camper.isExternal) return;
  const date = today();
  const existing = await ctx.db
    .query("morningCheckIns")
    .withIndex("by_camper_date", (q) => q.eq("camperId", camper._id).eq("date", date))
    .first();
  if (existing) return;
  await ctx.db.insert("morningCheckIns", {
    camperId: camper._id,
    date,
    checkedInAt: Date.now(),
    checkedInBy: `${staffName} (Before Care)`,
    fromBeforeCare: true,
  });
}

// Undoing Before Care "In" removes only the arrival it created, and keeps it if
// the bunk has since confirmed the camper is really here.
export async function removeBeforeCareArrival(ctx: MutationCtx, camper: Doc<"campers">) {
  if (camper.bunkConfirmed) return;
  const row = await ctx.db
    .query("morningCheckIns")
    .withIndex("by_camper_date", (q) => q.eq("camperId", camper._id).eq("date", today()))
    .first();
  if (row?.fromBeforeCare) await ctx.db.delete(row._id);
}

async function requireAccess(ctx: MutationCtx, staffId: Id<"staff">) {
  const staff = await ctx.db.get(staffId);
  if (!staff || staff.isActive === false || !canUseMorningCheckIn(staff)) {
    throw new Error("Not authorized for morning check-in");
  }
  return staff;
}

// Always records against the current day. Safe to call twice or from two devices
// at once: the first check-in wins and later ones change nothing.
export const checkIn = mutation({
  args: {
    camperId: v.id("campers"),
    staffId: v.id("staff"),
    // Must be true to check in a camper who is marked absent today.
    clearAbsent: v.optional(v.boolean()),
  },
  handler: async (ctx, { camperId, staffId, clearAbsent }) => {
    const staff = await requireAccess(ctx, staffId);
    const camper = await ctx.db.get(camperId);
    if (!camper || camper.isActive === false || camper.isExternal) return { status: "notOnRoster" as const };

    const date = today();
    const existing = await ctx.db
      .query("morningCheckIns")
      .withIndex("by_camper_date", (q) => q.eq("camperId", camperId).eq("date", date))
      .first();
    if (existing) return { status: "alreadyCheckedIn" as const };

    // Bunk attendance is locked while a camper is marked absent, so arriving has
    // to lift the mark. Remember what was lifted so an undo can put it back.
    const override = await ctx.db
      .query("dailyOverrides")
      .withIndex("by_camper_date", (q) => q.eq("camperId", camperId).eq("date", date))
      .first();
    const absentOverride = override?.isAbsent === true && override.status !== "cleared";
    const absentStatus = camper.arrivalStatus === "Absent";
    const wasAbsent = absentOverride || absentStatus;
    if (wasAbsent && !clearAbsent) return { status: "markedAbsent" as const };

    const now = Date.now();
    if (absentOverride && override) {
      await ctx.db.patch(override._id, { isAbsent: undefined, updatedBy: staff.name, updatedAt: now });
    }
    if (absentStatus) await ctx.db.patch(camperId, { arrivalStatus: undefined });

    await ctx.db.insert("morningCheckIns", {
      camperId,
      date,
      checkedInAt: now,
      checkedInBy: staff.name,
      ...(absentOverride ? { liftedAbsentOverride: true } : {}),
      ...(absentStatus ? { liftedAbsentStatus: true } : {}),
    });
    await ctx.db.insert("attendanceLogs", {
      camperId,
      date,
      checkpoint: "Arrival",
      status: wasAbsent ? "Morning check-in (absent mark removed)" : "Morning check-in",
      staffName: staff.name,
      timestamp: now,
    });
    return { status: "checkedIn" as const };
  },
});

// Correct an accidental check-in. Leaves bunk attendance exactly as it is.
export const undo = mutation({
  args: { camperId: v.id("campers"), staffId: v.id("staff") },
  handler: async (ctx, { camperId, staffId }) => {
    const staff = await requireAccess(ctx, staffId);
    const date = today();
    const row = await ctx.db
      .query("morningCheckIns")
      .withIndex("by_camper_date", (q) => q.eq("camperId", camperId).eq("date", date))
      .first();
    if (!row) return;

    await ctx.db.delete(row._id);

    // Put back an absent mark this check-in lifted, unless the bunk has since
    // confirmed the camper is really here.
    const camper = await ctx.db.get(camperId);
    let restored = false;
    if (camper && !camper.bunkConfirmed) {
      if (row.liftedAbsentStatus) {
        await ctx.db.patch(camperId, { arrivalStatus: "Absent" });
        restored = true;
      }
      if (row.liftedAbsentOverride) {
        const override = await ctx.db
          .query("dailyOverrides")
          .withIndex("by_camper_date", (q) => q.eq("camperId", camperId).eq("date", date))
          .first();
        if (override && override.status !== "cleared") {
          await ctx.db.patch(override._id, { isAbsent: true, updatedBy: staff.name, updatedAt: Date.now() });
          restored = true;
        }
      }
    }

    await ctx.db.insert("attendanceLogs", {
      camperId,
      date,
      checkpoint: "Arrival",
      status: restored ? "Morning check-in undone (absent mark restored)" : "Morning check-in undone",
      staffName: staff.name,
      timestamp: Date.now(),
    });
  },
});
