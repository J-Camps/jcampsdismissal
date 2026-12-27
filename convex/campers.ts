import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { NOTIFICATIONS_ENABLED } from "./featureFlags";
import { addBeforeCareArrival, removeBeforeCareArrival } from "./morningCheckIns";

const today = () => new Date().toISOString().split("T")[0];

// Full display name for notifications (matches the UI's camperName helper).
const displayName = (c: { name: string; preferredName?: string; lastName?: string }) =>
  c.preferredName ? `${c.preferredName}${c.lastName ? " " + c.lastName : ""}` : c.name;

// ─── Queries ────────────────────────────────────────────────────────────────

export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("campers").collect();
  },
});

export const getByCode = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    return await ctx.db
      .query("campers")
      .withIndex("by_code", (q) => q.eq("code", code))
      .collect();
  },
});

export const active = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("campers").collect();
    return all.filter((c) => c.status === "Called" || c.status === "Assigned");
  },
});

export const forRunner = query({
  args: { runner: v.string() },
  handler: async (ctx, { runner }) => {
    const mine = await ctx.db
      .query("campers")
      .withIndex("by_runner", (q) => q.eq("runner", runner))
      .collect();
    return mine.filter((c) => c.status !== "Dismissed");
  },
});

export const getBunkRoster = query({
  args: { bunk: v.string() },
  handler: async (ctx, { bunk }) => {
    return await ctx.db
      .query("campers")
      .withIndex("by_bunk", (q) => q.eq("bunk", bunk))
      .collect();
  },
});

// Combined roster across several bunks (deduped by camper id). Backs the
// counselor view when one counselor covers more than one bunk.
export const getBunkRosterMulti = query({
  args: { bunks: v.array(v.string()) },
  handler: async (ctx, { bunks }) => {
    const results = await Promise.all(
      bunks.map((bunk) =>
        ctx.db
          .query("campers")
          .withIndex("by_bunk", (q) => q.eq("bunk", bunk))
          .collect(),
      ),
    );
    // A camper only lives in one bunk, but dedupe by id defensively so an
    // accidental duplicate bunk name can never list a camper twice.
    const byId = new Map(results.flat().map((c) => [c._id, c] as const));
    return [...byId.values()];
  },
});

export const getBusRoutes = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("campers").collect();
    const routes = new Set<string>();
    for (const c of all) {
      if (c.arrivalMethod?.toLowerCase().includes("bus")) routes.add(c.arrivalMethod);
      if (c.dismissalMethod?.toLowerCase().includes("bus")) routes.add(c.dismissalMethod);
      if (c.busRoute) routes.add(c.busRoute);
    }
    return [...routes].sort();
  },
});

export const getBunks = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("campers").collect();
    return [...new Set(all.map((c) => c.bunk).filter(Boolean))].sort() as string[];
  },
});

// All campers enrolled in Before Care (via arrivalMethod or legacy beforeCare flag)
export const getBeforeCareRoster = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("campers").collect();
    return all.filter((c) => c.arrivalMethod === "Before Care" || c.beforeCare);
  },
});

// All campers enrolled in After Care (via dismissalMethod, legacy afterCare flag, or afterCareProgram)
export const getAfterCareRoster = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("campers").collect();
    return all.filter((c) => c.dismissalMethod === "After Care" || c.afterCare || c.afterCareProgram);
  },
});

// All campers assigned to a given bus route (via arrivalMethod/dismissalMethod or legacy busRoute)
export const getBusRoster = query({
  args: { route: v.string() },
  handler: async (ctx, { route }) => {
    const all = await ctx.db.query("campers").collect();
    return all.filter((c) => c.arrivalMethod === route || c.dismissalMethod === route || c.busRoute === route);
  },
});

// All campers who buy lunch (no lunchInfo set means they buy rather than bring).
// Used by the lunch distributor view to track who has picked up their bought lunch.
export const getLunchBuyers = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("campers").collect();
    return all.filter((c) => !c.lunchInfo?.trim());
  },
});

// All campers scheduled into a given activity group during a given period
export const getPeriodRoster = query({
  args: { period: v.string(), group: v.string() },
  handler: async (ctx, { period, group }) => {
    const all = await ctx.db.query("campers").collect();
    return all.filter((c) => c.periodGroups?.[period] === group);
  },
});

// ─── Create ──────────────────────────────────────────────────────────────────

export const create = mutation({
  args: {
    name: v.string(),
    bunk: v.string(),
    code: v.string(),
    status: v.optional(v.union(v.literal("Waiting"), v.literal("Called"), v.literal("Assigned"), v.literal("Picked Up"), v.literal("Dismissed"))),
    preferredName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    unit: v.optional(v.string()),
    grade: v.optional(v.string()),
    campSection: v.optional(v.union(v.literal("Lower"), v.literal("Middle"), v.literal("Upper"), v.literal("CIT"), v.literal("Swim"), v.literal("Sports"), v.literal("Tennis"), v.literal("Specialty"))),
    camp: v.optional(v.string()),
    campDivision: v.optional(v.string()),
    busRoute: v.optional(v.string()),
    transportationType: v.optional(v.union(v.literal("Bus"), v.literal("AfterCare"), v.literal("Carline"), v.literal("WalkUp"))),
    lunchInfo: v.optional(v.string()),
    hasAllergies: v.optional(v.boolean()),
    allergyDetails: v.optional(v.string()),
    hasNotes: v.optional(v.boolean()),
    swimCamp: v.optional(v.boolean()),
    beforeCare: v.optional(v.boolean()),
    afterCare: v.optional(v.boolean()),
    defaultMorningArrival: v.optional(v.string()),
    defaultAfternoonDismissal: v.optional(v.string()),
    photoUrl: v.optional(v.string()),
    arrivalMethod: v.optional(v.string()),
    dismissalMethod: v.optional(v.string()),
    camperNotes: v.optional(v.string()),
    periodGroups: v.optional(v.record(v.string(), v.string())),
    busStop: v.optional(v.string()),
    walkPermission: v.optional(v.boolean()),
    afterCareProgram: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("campers", {
      ...args,
      status: args.status ?? "Waiting",
    });
  },
});

// ─── Admin Edit (with audit log) ────────────────────────────────────────────

export const adminEdit = mutation({
  args: {
    id: v.id("campers"),
    staffName: v.string(),
    preferredName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    bunk: v.optional(v.string()),
    code: v.optional(v.string()),
    grade: v.optional(v.string()),
    arrivalMethod: v.optional(v.string()),
    dismissalMethod: v.optional(v.string()),
    photoUrl: v.optional(v.string()),
    allergyNotes: v.optional(v.string()),
    camperNotes: v.optional(v.string()),
    swimCamp: v.optional(v.boolean()),
  },
  handler: async (ctx, { id, staffName, allergyNotes, camperNotes, preferredName, swimCamp, ...fields }) => {
    const camper = await ctx.db.get(id);
    if (!camper) return;

    const patch: Record<string, unknown> = { ...fields };

    if (preferredName !== undefined) {
      patch.preferredName = preferredName;
      patch.name = preferredName;
    }
    if (allergyNotes !== undefined) {
      patch.allergyDetails = allergyNotes.trim() || undefined;
      patch.hasAllergies = !!allergyNotes.trim();
    }
    if (camperNotes !== undefined) {
      patch.camperNotes = camperNotes.trim() || undefined;
      patch.hasNotes = !!camperNotes.trim();
    }
    // Only when it really changes, so untagged campers don't gain log noise.
    if (swimCamp !== undefined && swimCamp !== !!camper.swimCamp) patch.swimCamp = swimCamp;

    // Build audit log of what changed
    const changes: string[] = [];
    for (const [key, val] of Object.entries(patch)) {
      const old = (camper as Record<string, unknown>)[key];
      if (old !== val) changes.push(`${key}: ${JSON.stringify(old)} → ${JSON.stringify(val)}`);
    }

    if (changes.length === 0) return;

    await ctx.db.patch(id, patch);
    await ctx.db.insert("attendanceLogs", {
      camperId: id,
      date: today(),
      checkpoint: "BunkConfirm" as const,
      status: `Admin edit: ${changes.join(", ")}`,
      staffName,
      timestamp: Date.now(),
    });
  },
});

// ─── Existing Mutations ──────────────────────────────────────────────────────

export const callByCode = mutation({
  args: { code: v.string(), source: v.union(v.literal("Carline"), v.literal("Walk-Up")) },
  handler: async (ctx, { code, source }) => {
    const matches = await ctx.db
      .query("campers")
      .withIndex("by_code", (q) => q.eq("code", code))
      .collect();
    for (const c of matches) {
      if (c.status === "Waiting") {
        await ctx.db.patch(c._id, { status: "Called", callSource: source, tCalled: Date.now() });
        await ctx.db.insert("attendanceLogs", {
          camperId: c._id,
          date: today(),
          checkpoint: "Called",
          status: `Called via ${source}`,
          staffName: source,
          timestamp: Date.now(),
        });
        // Notify the camper's bunk counselor(s). Fire-and-forget; no-ops unless
        // PUSH_ENABLED is on and a counselor has opted in on a device.
        if (NOTIFICATIONS_ENABLED) {
          await ctx.scheduler.runAfter(0, internal.push.notifyCamperEvent, {
            camperId: c._id,
            title: "Pickup called",
            body: `${displayName(c)} was called for pickup (${source})`,
            url: "/",
            tag: `called-${c._id}`,
          });
        }
      }
    }
  },
});

export const assign = mutation({
  args: { id: v.id("campers"), runner: v.string() },
  handler: async (ctx, { id, runner }) => {
    await ctx.db.patch(id, { status: "Assigned", runner, tAssigned: Date.now() });
    await ctx.db.insert("attendanceLogs", {
      camperId: id,
      date: today(),
      checkpoint: "AssignedRunner",
      status: `Assigned to ${runner}`,
      staffName: "Dispatcher",
      timestamp: Date.now(),
    });
  },
});

export const cancelCall = mutation({
  args: { id: v.id("campers") },
  handler: async (ctx, { id }) => {
    await ctx.db.patch(id, {
      status: "Waiting", callSource: undefined, runner: undefined,
      tCalled: undefined, tAssigned: undefined,
    });
  },
});

export const pickUp = mutation({
  args: { id: v.id("campers") },
  handler: async (ctx, { id }) => {
    await ctx.db.patch(id, { status: "Picked Up", tPickedUp: Date.now() });
    await ctx.db.insert("attendanceLogs", {
      camperId: id,
      date: today(),
      checkpoint: "PickedUp",
      status: "Picked up",
      staffName: "Runner",
      timestamp: Date.now(),
    });
  },
});

export const dismiss = mutation({
  args: { id: v.id("campers") },
  handler: async (ctx, { id }) => {
    await ctx.db.patch(id, { status: "Dismissed", tDismissed: Date.now() });
  },
});

// Clear live daily state for all campers to start a fresh day.
// Does NOT touch the dailyOverrides table — future and today's overrides survive.
// Today's overrides automatically stop showing when the date changes.
export const clearDailyState = mutation({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("campers").collect();
    for (const c of all) {
      await ctx.db.patch(c._id, {
        status: "Waiting",
        callSource: undefined,
        runner: undefined,
        note: undefined,
        tCalled: undefined,
        tAssigned: undefined,
        tPickedUp: undefined,
        tDismissed: undefined,
        arrivalStatus: undefined,
        arrivalType: undefined,
        bunkConfirmed: undefined,
        tBunkConfirmed: undefined,
        leftEarly: undefined,
        tLeftEarly: undefined,
        attendanceNote: undefined,
        // Before Care, After Care and bus check-offs. A stale After Care "In"
        // would hide the bunk's called-for-pickup alert the next day.
        dailyCheckpoints: undefined,
        dailyCheckpointsOut: undefined,
      });
    }
    // Arrivals are part of today's live attendance, so clear those too.
    const checkIns = await ctx.db
      .query("morningCheckIns")
      .withIndex("by_date", (q) => q.eq("date", today()))
      .collect();
    for (const r of checkIns) await ctx.db.delete(r._id);
  },
});

// Alias for backward compat — prefer clearDailyState in new code.
export const resetDay = clearDailyState;

// ─── Nuclear option: wipe every camper and all their related rows ─────────────
// Staff, roles, and app config are untouched.
// Used only before uploading a fresh weekly/session camper CSV.
export const deleteAllCampers = mutation({
  args: {},
  handler: async (ctx) => {
    const campers = await ctx.db.query("campers").collect();
    const camperIds = new Set(campers.map(c => c._id));

    // Delete related rows first so foreign-key references are gone before campers
    const overrides = await ctx.db.query("dailyOverrides").collect();
    for (const r of overrides) {
      if (camperIds.has(r.camperId)) await ctx.db.delete(r._id);
    }

    const exceptions = await ctx.db.query("attendanceExceptions").collect();
    for (const r of exceptions) {
      if (camperIds.has(r.camperId)) await ctx.db.delete(r._id);
    }

    const logs = await ctx.db.query("attendanceLogs").collect();
    for (const r of logs) {
      if (camperIds.has(r.camperId)) await ctx.db.delete(r._id);
    }

    const checkIns = await ctx.db.query("morningCheckIns").collect();
    for (const r of checkIns) {
      if (camperIds.has(r.camperId)) await ctx.db.delete(r._id);
    }

    // Now delete the campers themselves
    for (const c of campers) {
      await ctx.db.delete(c._id);
    }

    return { deleted: campers.length };
  },
});

// ─── Batched camper wipe (the reliable one) ──────────────────────────────────
// The old deleteAllCampers above `collect()`s entire tables (attendanceLogs
// especially grows every day), which blows Convex's per-transaction document
// limits once a season of data has accumulated — the mutation throws and the
// "Delete All Campers" button hangs. This version deletes a bounded number of
// campers per call and removes each camper's related rows through that camper's
// own index (no full-table scans), returning `done` once no campers remain. The
// client calls it in a loop until `done` is true.
export const deleteCampersBatch = mutation({
  args: { batchSize: v.optional(v.number()) },
  handler: async (ctx, { batchSize }) => {
    const limit = Math.max(1, Math.min(batchSize ?? 25, 100));
    const campers = await ctx.db.query("campers").take(limit);

    for (const c of campers) {
      const id = c._id;

      // Tables keyed by camper via a "by_camper_date" index.
      for (const r of await ctx.db.query("dailyOverrides").withIndex("by_camper_date", q => q.eq("camperId", id)).collect())
        await ctx.db.delete(r._id);
      for (const r of await ctx.db.query("attendanceExceptions").withIndex("by_camper_date", q => q.eq("camperId", id)).collect())
        await ctx.db.delete(r._id);
      for (const r of await ctx.db.query("attendanceLogs").withIndex("by_camper_date", q => q.eq("camperId", id)).collect())
        await ctx.db.delete(r._id);
      for (const r of await ctx.db.query("lunchRecords").withIndex("by_camper_date", q => q.eq("camperId", id)).collect())
        await ctx.db.delete(r._id);
      for (const r of await ctx.db.query("periodAttendanceRecords").withIndex("by_camper_date", q => q.eq("camperId", id)).collect())
        await ctx.db.delete(r._id);
      for (const r of await ctx.db.query("morningCheckIns").withIndex("by_camper_date", q => q.eq("camperId", id)).collect())
        await ctx.db.delete(r._id);
      for (const r of await ctx.db.query("trackAttendanceRecords").withIndex("by_camper_date", q => q.eq("camperId", id)).collect())
        await ctx.db.delete(r._id);

      // Tables keyed by camper via a "by_camper" index.
      for (const r of await ctx.db.query("periodScheduleRecords").withIndex("by_camper", q => q.eq("camperId", id)).collect())
        await ctx.db.delete(r._id);
      for (const r of await ctx.db.query("periodSchedules").withIndex("by_camper", q => q.eq("camperId", id)).collect())
        await ctx.db.delete(r._id);

      await ctx.db.delete(id);
    }

    const remaining = await ctx.db.query("campers").take(1);
    return { deleted: campers.length, done: remaining.length === 0 };
  },
});

// ─── New Attendance Mutations ────────────────────────────────────────────────

export const updateArrival = mutation({
  args: {
    id: v.id("campers"),
    arrivalType: v.union(
      v.literal("Bus"),
      v.literal("Carline"),
      v.literal("BeforeCare"),
      v.literal("WalkIn"),
      v.literal("Director"),
    ),
    staffName: v.string(),
  },
  handler: async (ctx, { id, arrivalType, staffName }) => {
    await ctx.db.patch(id, { arrivalStatus: "Arrived", arrivalType });
    await ctx.db.insert("attendanceLogs", {
      camperId: id,
      date: today(),
      checkpoint: "Arrival",
      status: `Arrived via ${arrivalType}`,
      staffName,
      timestamp: Date.now(),
    });
  },
});

export const confirmWithBunk = mutation({
  args: { id: v.id("campers"), staffName: v.string() },
  handler: async (ctx, { id, staffName }) => {
    const camper = await ctx.db.get(id);
    if (!camper) return;

    await ctx.db.patch(id, { bunkConfirmed: true, tBunkConfirmed: Date.now(), leftEarly: undefined, arrivalStatus: "Arrived" });
    await ctx.db.insert("attendanceLogs", {
      camperId: id,
      date: today(),
      checkpoint: "BunkConfirm",
      status: "Confirmed with bunk",
      staffName,
      timestamp: Date.now(),
    });
  },
});

export const unconfirmWithBunk = mutation({
  args: { id: v.id("campers") },
  handler: async (ctx, { id }) => {
    await ctx.db.patch(id, { bunkConfirmed: undefined, tBunkConfirmed: undefined, leftEarly: undefined, tLeftEarly: undefined });
  },
});

// Mark a camper absent for the day (counselor)
export const markAbsent = mutation({
  args: { id: v.id("campers"), staffName: v.string() },
  handler: async (ctx, { id, staffName }) => {
    const c = await ctx.db.get(id);
    await ctx.db.patch(id, { arrivalStatus: "Absent", bunkConfirmed: false });
    await ctx.db.insert("attendanceLogs", {
      camperId: id,
      date: today(),
      checkpoint: "Arrival",
      status: "Marked absent",
      staffName,
      timestamp: Date.now(),
    });
    if (c && NOTIFICATIONS_ENABLED) {
      await ctx.scheduler.runAfter(0, internal.push.notifyAdmins, {
        title: "Camper marked absent",
        body: `${displayName(c)} (${c.bunk}) marked absent by ${staffName}`,
        url: "/",
        tag: `absent-${id}`,
      });
    }
  },
});

// Reset a single camper's morning status back to "Not Checked In"
export const resetMorningStatus = mutation({
  args: { id: v.id("campers") },
  handler: async (ctx, { id }) => {
    await ctx.db.patch(id, {
      arrivalStatus: undefined,
      bunkConfirmed: false,
      leftEarly: undefined,
      tLeftEarly: undefined,
    });
  },
});

// Camper checked in earlier but has now left for the day (still "out")
export const markLeftEarly = mutation({
  args: { id: v.id("campers"), staffName: v.string() },
  handler: async (ctx, { id, staffName }) => {
    const camper = await ctx.db.get(id);
    if (!camper) return;

    await ctx.db.patch(id, { leftEarly: true, tLeftEarly: Date.now() });
    await ctx.db.insert("attendanceLogs", {
      camperId: id,
      date: today(),
      checkpoint: "LeftEarly",
      status: "Left bunk",
      staffName,
      timestamp: Date.now(),
    });
  },
});

// Undo a "left early" mark — camper is back / still here
export const undoLeftEarly = mutation({
  args: { id: v.id("campers") },
  handler: async (ctx, { id }) => {
    await ctx.db.patch(id, { leftEarly: undefined, tLeftEarly: undefined });
  },
});

// ── Admin daily flags ─────────────────────────────────────────────────────

// Toggle a camper Absent for the day (admin office flag, set before camp).
export const setAbsent = mutation({
  args: { id: v.id("campers"), absent: v.boolean(), staffName: v.string() },
  handler: async (ctx, { id, absent, staffName }) => {
    if (absent) {
      const c = await ctx.db.get(id);
      await ctx.db.patch(id, { arrivalStatus: "Absent", bunkConfirmed: false, leftEarly: false });
      await ctx.db.insert("attendanceLogs", {
        camperId: id, date: today(), checkpoint: "Arrival",
        status: "Marked absent", staffName, timestamp: Date.now(),
      });
      if (c && NOTIFICATIONS_ENABLED) {
        await ctx.scheduler.runAfter(0, internal.push.notifyAdmins, {
          title: "Camper marked absent",
          body: `${displayName(c)} (${c.bunk}) marked absent by ${staffName}`,
          url: "/",
          tag: `absent-${id}`,
        });
      }
    } else {
      const c = await ctx.db.get(id);
      if (c?.arrivalStatus === "Absent") await ctx.db.patch(id, { arrivalStatus: undefined });
    }
  },
});

// Late drop-off flag with arrival time ("HH:MM", empty string clears).
// Dual-writes: legacy camper field (for same-day display) + dailyOverrides (date-safe).
export const setLateDropoff = mutation({
  args: { id: v.id("campers"), time: v.string(), staffName: v.optional(v.string()) },
  handler: async (ctx, { id, time, staffName = "Admin" }) => {
    const val = time.trim() ? time.trim() : undefined;
    // Update legacy embedded field (still read by bunk row display)
    await ctx.db.patch(id, { lateDropoffTime: val });
    // Upsert into date-scoped table so future-day plans survive rollover
    const d = today();
    const existing = await ctx.db
      .query("dailyOverrides")
      .withIndex("by_camper_date", q => q.eq("camperId", id).eq("date", d))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { lateDropoffTime: val, updatedBy: staffName, updatedAt: Date.now() });
    } else {
      await ctx.db.insert("dailyOverrides", { camperId: id, date: d, lateDropoffTime: val, createdBy: staffName, createdAt: Date.now() });
    }
  },
});

// Early pickup flag with pickup time ("HH:MM", empty string clears).
// Dual-writes: legacy camper field + dailyOverrides.
export const setEarlyPickup = mutation({
  args: { id: v.id("campers"), time: v.string(), staffName: v.optional(v.string()) },
  handler: async (ctx, { id, time, staffName = "Admin" }) => {
    const val = time.trim() ? time.trim() : undefined;
    await ctx.db.patch(id, { earlyPickupTime: val });
    const d = today();
    const existing = await ctx.db
      .query("dailyOverrides")
      .withIndex("by_camper_date", q => q.eq("camperId", id).eq("date", d))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { earlyPickupTime: val, updatedBy: staffName, updatedAt: Date.now() });
    } else {
      await ctx.db.insert("dailyOverrides", { camperId: id, date: d, earlyPickupTime: val, createdBy: staffName, createdAt: Date.now() });
    }
  },
});

// Set one-day arrival or dismissal override. Dual-writes.
export const setDailyOverride = mutation({
  args: {
    id:       v.id("campers"),
    kind:     v.union(v.literal("arrival"), v.literal("dismissal")),
    override: v.optional(v.string()),
    staffName: v.optional(v.string()),
  },
  handler: async (ctx, { id, kind, override, staffName = "Admin" }) => {
    if (kind === "arrival") {
      await ctx.db.patch(id, { dailyArrivalOverride: override });
    } else {
      await ctx.db.patch(id, { dailyDismissalOverride: override });
    }
    const d = today();
    const field = kind === "arrival" ? "morningArrival" : "afternoonDismissal";
    const existing = await ctx.db
      .query("dailyOverrides")
      .withIndex("by_camper_date", q => q.eq("camperId", id).eq("date", d))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { [field]: override, updatedBy: staffName, updatedAt: Date.now() });
    } else {
      await ctx.db.insert("dailyOverrides", { camperId: id, date: d, [field]: override, createdBy: staffName, createdAt: Date.now() });
    }
  },
});

// Set or clear a counselor-visible attendance note
export const setAttendanceNote = mutation({
  args: { id: v.id("campers"), note: v.string() },
  handler: async (ctx, { id, note }) => {
    await ctx.db.patch(id, { attendanceNote: note.trim() ? note.trim() : undefined });
  },
});

// Mark a camper Present/Absent for a specific period (specialists & period-running counselors)
export const setPeriodAttendance = mutation({
  args: {
    id: v.id("campers"),
    period: v.string(),
    status: v.union(v.literal("Present"), v.literal("Absent")),
    staffName: v.string(),
  },
  handler: async (ctx, { id, period, status, staffName }) => {
    const camper = await ctx.db.get(id);
    if (!camper) return;
    const periodAttendance = { ...(camper.periodAttendance ?? {}), [period]: status };
    await ctx.db.patch(id, { periodAttendance });
    await ctx.db.insert("attendanceLogs", {
      camperId: id,
      date: today(),
      checkpoint: period as "Period1" | "Period2" | "Period3" | "Period4" | "Period5" | "Period6",
      status: `${status} for ${period}`,
      staffName,
      timestamp: Date.now(),
    });
  },
});

// Generic per-day checkpoint check-off (Before Care, After Care, Lunch, Bus sheets).
// "in" phase = arrived/checked in; "out" phase = left/departed (only meaningful once "in" is true).
export const setCheckpoint = mutation({
  args: {
    id: v.id("campers"),
    checkpoint: v.union(
      v.literal("BeforeCare"), v.literal("AfterCare"), v.literal("Lunch"), v.literal("Bus"),
      v.literal("MorningBusIn"), v.literal("MorningBusRoom"),
      v.literal("AfternoonBusRoomIn"), v.literal("AfternoonBusOnBoard"), v.literal("AfternoonBusAtStop"),
    ),
    value: v.boolean(),
    staffName: v.string(),
    label: v.optional(v.string()), // optional human-friendly group name, e.g. "Bus 3"
    phase: v.optional(v.union(v.literal("in"), v.literal("out"))), // defaults to "in"
  },
  handler: async (ctx, { id, checkpoint, value, staffName, label, phase = "in" }) => {
    const camper = await ctx.db.get(id);
    if (!camper) return;

    if (phase === "out") {
      const dailyCheckpointsOut = { ...(camper.dailyCheckpointsOut ?? {}), [checkpoint]: value };
      await ctx.db.patch(id, { dailyCheckpointsOut });
      await ctx.db.insert("attendanceLogs", {
        camperId: id,
        date: today(),
        checkpoint,
        status: value ? `Checked out${label ? ` (${label})` : ""}` : `Undid check out${label ? ` (${label})` : ""}`,
        staffName,
        timestamp: Date.now(),
      });
      return;
    }

    const dailyCheckpoints = { ...(camper.dailyCheckpoints ?? {}), [checkpoint]: value };
    const patch: Record<string, unknown> = { dailyCheckpoints };

    // Turning "in" off also clears "out" — can't be checked out without checking in.
    if (!value && camper.dailyCheckpointsOut?.[checkpoint]) {
      patch.dailyCheckpointsOut = { ...camper.dailyCheckpointsOut, [checkpoint]: false };
    }

    await ctx.db.patch(id, patch);
    if (checkpoint === "BeforeCare") {
      if (value) await addBeforeCareArrival(ctx, camper, staffName);
      else await removeBeforeCareArrival(ctx, camper);
    }
    await ctx.db.insert("attendanceLogs", {
      camperId: id,
      date: today(),
      checkpoint,
      status: value ? `Checked in${label ? ` (${label})` : ""}` : `Unchecked${label ? ` (${label})` : ""}`,
      staffName,
      timestamp: Date.now(),
    });

    // Notify the camper's bunk counselor(s) on meaningful arrival/boarding
    // events only (not every check/uncheck). Fire-and-forget; gated by switch.
    const CHECKPOINT_MSG: Partial<Record<typeof checkpoint, string>> = {
      MorningBusIn: "is on the morning bus",
      MorningBusRoom: "arrived in the bus room",
      AfterCare: "arrived at After Care",
      AfternoonBusOnBoard: "boarded the afternoon bus",
    };
    const verb = CHECKPOINT_MSG[checkpoint];
    if (NOTIFICATIONS_ENABLED && value && verb) {
      await ctx.scheduler.runAfter(0, internal.push.notifyCamperEvent, {
        camperId: id,
        title: "Attendance update",
        body: `${displayName(camper)} ${verb}${label ? ` (${label})` : ""}`,
        url: "/",
        tag: `checkpoint-${checkpoint}-${id}`,
      });
    }
  },
});

// The five bus checkpoints tracked on the Bus sheet (AM + PM).
const BUS_CHECKPOINT_KEYS = [
  "MorningBusIn",
  "MorningBusRoom",
  "AfternoonBusRoomIn",
  "AfternoonBusOnBoard",
  "AfternoonBusAtStop",
] as const;

// Clear today's bus attendance (all five bus checkpoints) for the given campers.
// Used by the "Reset attendance" button on the Bus view. Leaves non-bus
// checkpoints (before/after care, lunch, etc.) untouched.
export const resetBusCheckpoints = mutation({
  args: {
    ids: v.array(v.id("campers")),
    staffName: v.string(),
    label: v.optional(v.string()), // e.g. "Blue Bus" or "All Buses"
  },
  handler: async (ctx, { ids, staffName, label }) => {
    let cleared = 0;
    for (const id of ids) {
      const camper = await ctx.db.get(id);
      if (!camper) continue;

      const inState = { ...(camper.dailyCheckpoints ?? {}) };
      const outState = { ...(camper.dailyCheckpointsOut ?? {}) };
      let changed = false;
      for (const key of BUS_CHECKPOINT_KEYS) {
        if (inState[key]) { inState[key] = false; changed = true; }
        if (outState[key]) { outState[key] = false; changed = true; }
      }
      if (!changed) continue;

      await ctx.db.patch(id, { dailyCheckpoints: inState, dailyCheckpointsOut: outState });
      await ctx.db.insert("attendanceLogs", {
        camperId: id,
        date: today(),
        checkpoint: "MorningBusIn",
        status: `Bus attendance reset${label ? ` (${label})` : ""}`,
        staffName,
        timestamp: Date.now(),
      });
      cleared++;
    }
    return { cleared };
  },
});

// Clear today's Before Care or After Care attendance for the given campers.
// Used by the "Reset attendance" button on the Before/After Care views. Only
// touches the one care checkpoint; bus, lunch, and period state are untouched.
export const resetCareCheckpoint = mutation({
  args: {
    ids: v.array(v.id("campers")),
    checkpoint: v.union(v.literal("BeforeCare"), v.literal("AfterCare")),
    staffName: v.string(),
  },
  handler: async (ctx, { ids, checkpoint, staffName }) => {
    const label = checkpoint === "BeforeCare" ? "Before Care" : "After Care";
    let cleared = 0;
    for (const id of ids) {
      const camper = await ctx.db.get(id);
      if (!camper) continue;

      const hasIn = !!camper.dailyCheckpoints?.[checkpoint];
      const hasOut = !!camper.dailyCheckpointsOut?.[checkpoint];
      if (!hasIn && !hasOut) continue;

      await ctx.db.patch(id, {
        dailyCheckpoints: { ...(camper.dailyCheckpoints ?? {}), [checkpoint]: false },
        dailyCheckpointsOut: { ...(camper.dailyCheckpointsOut ?? {}), [checkpoint]: false },
      });
      if (checkpoint === "BeforeCare") await removeBeforeCareArrival(ctx, camper);
      await ctx.db.insert("attendanceLogs", {
        camperId: id,
        date: today(),
        checkpoint,
        status: `${label} attendance reset`,
        staffName,
        timestamp: Date.now(),
      });
      cleared++;
    }
    return { cleared };
  },
});

// ─── Admin Camper Management ────────────────────────────────────────────────

export const deactivate = mutation({
  args: { id: v.id("campers"), staffName: v.string() },
  handler: async (ctx, { id, staffName }) => {
    await ctx.db.patch(id, { isActive: false });
    await ctx.db.insert("attendanceLogs", {
      camperId: id, date: today(), checkpoint: "BunkConfirm",
      status: "Deactivated", staffName, timestamp: Date.now(),
    });
  },
});

export const reactivate = mutation({
  args: { id: v.id("campers"), staffName: v.string() },
  handler: async (ctx, { id, staffName }) => {
    await ctx.db.patch(id, { isActive: true });
    await ctx.db.insert("attendanceLogs", {
      camperId: id, date: today(), checkpoint: "BunkConfirm",
      status: "Reactivated", staffName, timestamp: Date.now(),
    });
  },
});

export const adminUpdate = mutation({
  args: {
    id: v.id("campers"),
    staffName: v.string(),
    preferredName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    bunk: v.optional(v.string()),
    camp: v.optional(v.string()),
    campDivision: v.optional(v.string()),
    code: v.optional(v.string()),
    grade: v.optional(v.string()),
    arrivalMethod: v.optional(v.string()),
    dismissalMethod: v.optional(v.string()),
    photoUrl: v.optional(v.string()),
    allergyDetails: v.optional(v.string()),
    camperNotes: v.optional(v.string()),
    swimCamp: v.optional(v.boolean()),
    lunchInfo: v.optional(v.string()),
    periodGroups: v.optional(v.record(v.string(), v.string())),
    isActive: v.optional(v.boolean()),
    busStop: v.optional(v.string()),
    walkPermission: v.optional(v.boolean()),
    afterCareProgram: v.optional(v.string()),
  },
  handler: async (ctx, { id, staffName, allergyDetails, camperNotes, preferredName, swimCamp, ...fields }) => {
    const camper = await ctx.db.get(id);
    if (!camper) return;

    const patch: Record<string, unknown> = { ...fields };

    if (preferredName !== undefined) {
      patch.preferredName = preferredName;
      patch.name = preferredName;
    }
    if (allergyDetails !== undefined) {
      patch.allergyDetails = allergyDetails.trim() || undefined;
      patch.hasAllergies = !!allergyDetails.trim();
    }
    if (camperNotes !== undefined) {
      patch.camperNotes = camperNotes.trim() || undefined;
      patch.hasNotes = !!camperNotes.trim();
    }
    // Only when it really changes, so untagged campers don't gain log noise.
    if (swimCamp !== undefined && swimCamp !== !!camper.swimCamp) patch.swimCamp = swimCamp;

    const changes: string[] = [];
    for (const [key, val] of Object.entries(patch)) {
      const old = (camper as Record<string, unknown>)[key];
      if (old !== val) changes.push(`${key}: ${JSON.stringify(old)} → ${JSON.stringify(val)}`);
    }

    if (changes.length === 0) return;

    await ctx.db.patch(id, patch);
    await ctx.db.insert("attendanceLogs", {
      camperId: id, date: today(), checkpoint: "BunkConfirm",
      status: `Admin update: ${changes.join(", ")}`, staffName, timestamp: Date.now(),
    });
  },
});

export const adminCreate = mutation({
  args: {
    preferredName: v.string(),
    lastName: v.optional(v.string()),
    bunk: v.string(),
    code: v.string(),
    camp: v.optional(v.string()),
    campDivision: v.optional(v.string()),
    grade: v.optional(v.string()),
    arrivalMethod: v.optional(v.string()),
    dismissalMethod: v.optional(v.string()),
    photoUrl: v.optional(v.string()),
    allergyDetails: v.optional(v.string()),
    camperNotes: v.optional(v.string()),
    swimCamp: v.optional(v.boolean()),
    lunchInfo: v.optional(v.string()),
    busStop: v.optional(v.string()),
    walkPermission: v.optional(v.boolean()),
    afterCareProgram: v.optional(v.string()),
    beforeCareProgram: v.optional(v.string()),
    isExternal: v.optional(v.boolean()),
    staffName: v.string(),
  },
  handler: async (ctx, { staffName, allergyDetails, camperNotes, ...args }) => {
    const id = await ctx.db.insert("campers", {
      ...args,
      name: args.preferredName,
      status: "Waiting",
      isActive: true,
      hasAllergies: !!(allergyDetails?.trim()),
      allergyDetails: allergyDetails?.trim() || undefined,
      hasNotes: !!(camperNotes?.trim()),
      camperNotes: camperNotes?.trim() || undefined,
    });
    await ctx.db.insert("attendanceLogs", {
      camperId: id, date: today(), checkpoint: "BunkConfirm",
      status: "Created by admin", staffName, timestamp: Date.now(),
    });
    return id;
  },
});

export const adminDelete = mutation({
  args: { id: v.id("campers"), staffName: v.string() },
  handler: async (ctx, { id }) => {
    const logs = await ctx.db
      .query("attendanceLogs")
      .withIndex("by_camper_date", q => q.eq("camperId", id))
      .first();
    if (logs) throw new Error("Cannot permanently delete a camper with attendance history. Deactivate instead.");
    await ctx.db.delete(id);
  },
});
