import type { Calendar, Employee, Leave } from "../lib/types";

export const cal = (over: Partial<Calendar["settings"]> = {}, holidays: Calendar["holidays"] = []): Calendar => ({
  settings: {
    weekendDays: [5, 6],
    deductingTypes: ["Annual", "Sick", "Emergency"],
    hoursPerDay: 8,
    allowedSignupDomains: ["aman.eg"],
    generalManagerId: null,
    carryForwardEnabled: true,
    carryForwardFromYear: 2026,
    ...over,
  },
  holidays,
});

export const emp = (over: Partial<Employee> = {}): Employee => ({
  id: "e1", name: "Ann", email: "ann@aman.eg", department: "Eng", position: "Dev", active: true, role: "employee",
  annualAllowance: 21, openingBalance2026: null, managerId: null, squadId: null, userId: null, createdAt: "2026-01-01", ...over,
});

let n = 0;
export const leave = (over: Partial<Leave> = {}): Leave => ({
  id: `l${++n}`, employeeId: "e1", type: "Annual", startDate: "2027-01-04", endDate: "2027-01-04", durationType: "full",
  startTime: null, endTime: null, hours: null, backupEmployeeId: null, attachmentPath: null, status: "Approved", notes: "", createdAt: "2026-12-01", ...over,
});
