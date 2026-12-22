// Server-only, READ-ONLY access to Team Leave Manager. Only `select` queries belong here.
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Employee, Holiday, Leave, Settings, Squad } from "./types";

export interface LeaveData {
  employees: Employee[];
  leaves: Leave[];
  squads: Squad[];
  holidays: Holiday[];
  settings: Settings;
}

const PAGE = 1000;

export function serviceClient(env: Record<string, string | undefined> = process.env): SupabaseClient {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

type Row = Record<string, never>;

async function all(sb: SupabaseClient, table: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.from(table).select("*").order("id").range(from, from + PAGE - 1);
    if (error) throw new Error(`Couldn't read ${table}: ${error.message}`);
    rows.push(...(data as Row[]));
    if (data.length < PAGE) return rows;
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const toEmployee = (r: any): Employee => ({
  id: r.id, name: r.name, email: r.email ?? "", department: r.department ?? "", position: r.position ?? "",
  active: r.active, role: r.role, annualAllowance: Number(r.annual_allowance),
  openingBalance2026: r.opening_balance_2026 == null ? null : Number(r.opening_balance_2026),
  managerId: r.manager_id, squadId: r.squad_id, userId: r.user_id, createdAt: r.created_at,
});
export const toLeave = (r: any): Leave => ({
  id: r.id, employeeId: r.employee_id, type: r.type, startDate: r.start_date, endDate: r.end_date,
  durationType: r.duration_type, startTime: r.start_time, endTime: r.end_time,
  hours: r.hours == null ? null : Number(r.hours), backupEmployeeId: r.backup_employee_id,
  attachmentPath: null, status: r.status, notes: "", createdAt: r.created_at,
});
export const toSettings = (r: any): Settings => ({
  weekendDays: r?.weekend_days ?? [5, 6],
  deductingTypes: r?.deducting_types ?? ["Annual", "Sick", "Emergency"],
  hoursPerDay: Number(r?.hours_per_day ?? 8),
  allowedSignupDomains: r?.allowed_signup_domains ?? [],
  generalManagerId: r?.general_manager_id ?? null,
  carryForwardEnabled: r?.carry_forward_enabled ?? true,
  carryForwardFromYear: r?.carry_forward_from_year ?? 2026,
});

export async function loadLeaveData(sb: SupabaseClient = serviceClient()): Promise<LeaveData> {
  const [employees, leaves, squads, holidays, settings] = await Promise.all([
    all(sb, "employees"), all(sb, "leaves"), all(sb, "squads"), all(sb, "public_holidays"), all(sb, "app_settings"),
  ]);
  return {
    employees: employees.map(toEmployee),
    leaves: leaves.map(toLeave),
    squads: squads.map((r: any) => ({ id: r.id, name: r.name, leadId: r.lead_id, focalPointId: r.focal_point_id })),
    holidays: holidays.map((r: any) => ({ id: r.id, name: r.name, startDate: r.start_date, endDate: r.end_date })),
    settings: toSettings(settings[0]),
  };
}
