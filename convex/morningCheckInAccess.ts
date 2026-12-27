// Who may change the master Morning Check-In; enforced by the backend.
// The screen is offered to the same roles in app/page.tsx (renderRoleView and
// MultiTabShell), so update both together.

export const MORNING_CHECK_IN_ROLES: readonly string[] = [
  "admin", "director", "frontdesk", "carline", "walkup",
];

export function canUseMorningCheckIn(staff: { role: string; extraRoles?: string[] }): boolean {
  return [staff.role, ...(staff.extraRoles ?? [])].some((r) => MORNING_CHECK_IN_ROLES.includes(r));
}
