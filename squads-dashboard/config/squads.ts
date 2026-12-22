// The dashboard's own squad list. Edit this file to change squads; nothing here is written anywhere.

export interface PersonRef {
  name: string;
  /** Optional: pin the exact leave-app email when the name alone doesn't match. */
  email?: string;
}

export interface SquadConfig {
  slug: string;
  name: string;
  focal: PersonRef;
  replacement: PersonRef;
  /** Jira project key; "" until the lead provides it. */
  jiraKey: string;
}

export const SQUADS: SquadConfig[] = [
  { slug: "fs-revamp", name: "FS Revamp", focal: { name: "Ahmed Yousry" }, replacement: { name: "Heba Adel" }, jiraKey: "FSR" },
  { slug: "fs-ongoing", name: "FS Ongoing", focal: { name: "Mostafa Mohamed" }, replacement: { name: "Yousef Ashraf" }, jiraKey: "FS" },
  { slug: "mf", name: "MF", focal: { name: "Sondos Ahmed" }, replacement: { name: "Nayera Khaled" }, jiraKey: "MICRO" },
  { slug: "integration", name: "Integration", focal: { name: "Mostafa Mohamed" }, replacement: { name: "Yousef Ashraf" }, jiraKey: "FI" },
  { slug: "bill-payment", name: "Bill Payment", focal: { name: "Zeyad Mamdouh" }, replacement: { name: "Mohanad Ashraf" }, jiraKey: "" },
  { slug: "ksa", name: "KSA", focal: { name: "Khater" }, replacement: { name: "Mohanad Ashraf" }, jiraKey: "" },
  { slug: "product", name: "Product", focal: { name: "Mohamed Magdy" }, replacement: { name: "Mohanad Ashraf" }, jiraKey: "" },
  { slug: "super-app", name: "Super App", focal: { name: "Ahmed Alaasy" }, replacement: { name: "Mostafa Gamal" }, jiraKey: "" },
];

/** "Too many out" flag: at least this share of the squad, or at least this many people. */
export const THRESHOLDS = { share: 0.3, people: 2 };

export const MICRO_BOARD = {
  projectKey: "MICRO",
  /** null = whatever sprint is open; set a sprint id to pin the chart to it. */
  pinnedSprintId: null as number | null,
};
