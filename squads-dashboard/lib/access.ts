export type Access = "ok" | "signed-out" | "no-access";

/** Only active employees with role "admin" may open the dashboard. */
export function decideAccess(userId: string | null | undefined, employee: { role: string; active: boolean } | null | undefined): Access {
  if (!userId) return "signed-out";
  return employee?.active && employee.role === "admin" ? "ok" : "no-access";
}
