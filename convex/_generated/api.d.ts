/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as attendanceLogs from "../attendanceLogs.js";
import type * as bunkSchedule from "../bunkSchedule.js";
import type * as busRoutes from "../busRoutes.js";
import type * as campStructure from "../campStructure.js";
import type * as campers from "../campers.js";
import type * as crons from "../crons.js";
import type * as dailyOverrides from "../dailyOverrides.js";
import type * as exceptions from "../exceptions.js";
import type * as featureFlags from "../featureFlags.js";
import type * as lunchRecords from "../lunchRecords.js";
import type * as morningCheckInAccess from "../morningCheckInAccess.js";
import type * as morningCheckIns from "../morningCheckIns.js";
import type * as periodAttendance from "../periodAttendance.js";
import type * as periodClasses from "../periodClasses.js";
import type * as periodDays from "../periodDays.js";
import type * as periodMigrations from "../periodMigrations.js";
import type * as periodScheduleRecords from "../periodScheduleRecords.js";
import type * as periodSchedules from "../periodSchedules.js";
import type * as push from "../push.js";
import type * as pushSend from "../pushSend.js";
import type * as staff from "../staff.js";
import type * as staffAssignments from "../staffAssignments.js";
import type * as trackAttendance from "../trackAttendance.js";
import type * as tracks from "../tracks.js";
import type * as uploadBatches from "../uploadBatches.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  attendanceLogs: typeof attendanceLogs;
  bunkSchedule: typeof bunkSchedule;
  busRoutes: typeof busRoutes;
  campStructure: typeof campStructure;
  campers: typeof campers;
  crons: typeof crons;
  dailyOverrides: typeof dailyOverrides;
  exceptions: typeof exceptions;
  featureFlags: typeof featureFlags;
  lunchRecords: typeof lunchRecords;
  morningCheckInAccess: typeof morningCheckInAccess;
  morningCheckIns: typeof morningCheckIns;
  periodAttendance: typeof periodAttendance;
  periodClasses: typeof periodClasses;
  periodDays: typeof periodDays;
  periodMigrations: typeof periodMigrations;
  periodScheduleRecords: typeof periodScheduleRecords;
  periodSchedules: typeof periodSchedules;
  push: typeof push;
  pushSend: typeof pushSend;
  staff: typeof staff;
  staffAssignments: typeof staffAssignments;
  trackAttendance: typeof trackAttendance;
  tracks: typeof tracks;
  uploadBatches: typeof uploadBatches;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
