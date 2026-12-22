import type { LeaveData } from "@/lib/leaveData";
import type { Employee, Leave, Settings } from "@/lib/types";
import type { Task } from "@/lib/jira";

export const TODAY = "2026-12-22"; // Tuesday

export const settings: Settings = {
  weekendDays: [5, 6], deductingTypes: ["Annual", "Sick", "Emergency"], hoursPerDay: 8,
  allowedSignupDomains: [], generalManagerId: null, carryForwardEnabled: true, carryForwardFromYear: 2026,
};

export const emp = (id: string, name: string, patch: Partial<Employee> = {}): Employee => ({
  id, name, email: `${id}@example.com`, department: "", position: "", active: true, role: "employee",
  annualAllowance: 21, openingBalance2026: null, managerId: null, squadId: null, userId: `u-${id}`, createdAt: "", ...patch,
});

export const leave = (id: string, employeeId: string, startDate: string, endDate: string, patch: Partial<Leave> = {}): Leave => ({
  id, employeeId, startDate, endDate, type: "Annual", status: "Approved", durationType: "full", startTime: null, endTime: null,
  hours: null, backupEmployeeId: null, attachmentPath: null, notes: "", createdAt: "", ...patch,
});

export const task = (key: string, assigneeId: string | null, patch: Partial<Task> = {}): Task => ({
  key, title: `Title ${key}`, status: "In Development", category: "indeterminate", dueDate: null, priority: "Medium",
  assigneeId, assignee: assigneeId && `Name ${assigneeId}`, url: `https://jira.example/browse/${key}`, ...patch,
});

/** Every focal point and replacement, plus a few squad members. "Khater" is deliberately missing. */
export function data(leaves: Leave[] = []): LeaveData {
  const employees = [
    emp("ahmedy", "Ahmed Yousry", { squadId: "sq1" }), emp("heba", "heba ADEL", { squadId: "sq1" }),
    emp("m1", "Member One", { squadId: "sq1" }), emp("m2", "Member Two", { squadId: "sq1" }),
    emp("m3", "Member Three", { squadId: "sq1" }), emp("gone", "Left Person", { squadId: "sq1", active: false }),
    emp("mostafa", "Mostafa Mohamed", { squadId: "sq2" }), emp("yousef", "Yousef Ashraf", { squadId: "sq2" }),
    emp("sondos", "Sondos Ahmed"), emp("nayera", "Nayera Khaled"), emp("zeyad", "Zeyad Mamdouh"),
    emp("mohanad", "Mohanad Ashraf"), emp("magdy", "Mohamed Magdy"), emp("alaasy", "Ahmed Alaasy"), emp("gamal", "Mostafa Gamal"),
    emp("boss", "The Lead", { role: "admin" }),
  ];
  return {
    employees, leaves, settings, holidays: [],
    squads: [
      { id: "sq1", name: "fs revamp", leadId: null, focalPointId: null },
      { id: "sq2", name: "FS Ongoing", leadId: null, focalPointId: null },
    ],
  };
}
