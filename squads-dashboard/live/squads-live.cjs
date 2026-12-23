// Squads Dashboard with your live Jira data, on your own computer only. Needs Node.js 18 or newer.
// Run:  node squads-live.cjs     then open http://localhost:3000
// It only reads from Jira (and, optionally, the leave app). Tokens stay in this window's memory and are never written to disk.
// Optional settings: squads-config.json next to this file (see squads-config.example.json). Never put tokens or keys in it.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");

const DEFAULT_SITE = "https://amanpmo.atlassian.net";
const DEFAULT_SQUADS = [
  ["FS Revamp", "Ahmed Yousry", "Heba Adel", "FSR"], ["FS Ongoing", "Mostafa Mohamed", "Yousef Ashraf", "FS"],
  ["MF", "Sondos Ahmed", "Nayera Khaled", "MICRO"], ["Integration", "Mostafa Mohamed", "Yousef Ashraf", "FI"],
  ["Bill Payment", "Zeyad Mamdouh", "Mohanad Ashraf", ""], ["KSA", "Khater", "Mohanad Ashraf", ""],
  ["Product", "Mohamed Magdy", "Mohanad Ashraf", ""], ["Super App", "Ahmed Alaasy", "Mostafa Gamal", ""],
].map(([name, focal, replacement, key]) => ({ name, focal, replacement, key, members: null }));

// ---------- Rules shared by this script and the page (the page receives this function's source). No outside references. ----------
function core() {
  const norm = (s) => String(s || "").normalize("NFC").split("@")[0].toLowerCase().replace(/[._\-]+/g, " ").replace(/\s+/g, " ").trim();
  const pretty = (s) => {
    let t = String(s || "").split("@")[0].replace(/\s+/g, " ").trim();
    if (!t.includes(" ")) t = t.replace(/[._]+/g, " ");
    return t === t.toLowerCase() ? t.replace(/(^|[ -])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : t;
  };
  // One spelling per person: alias map first, then configured names, then the best spelling seen.
  function makeResolver(aliases, known) {
    const alias = new Map(), best = new Map();
    for (const [canonical, list] of Object.entries(aliases || {}))
      for (const a of [canonical, ...list]) {
        alias.set(norm(a), canonical);
        if (String(a).includes("@")) alias.set(String(a).toLowerCase(), canonical);
      }
    const fixed = new Map((known || []).map((n) => [norm(n), n]));
    const score = (s) => (s.includes(" ") ? 2 : 0) + (s !== s.toLowerCase() && s !== s.toUpperCase() ? 1 : 0);
    const find = (name, email) => (email && alias.get(String(email).toLowerCase())) || alias.get(norm(name)) || (email && alias.get(norm(email))) || fixed.get(norm(name));
    return {
      see(name) {
        const p = pretty(name), k = norm(name);
        if (!best.has(k) || score(p) > score(best.get(k))) best.set(k, p);
      },
      resolve: (name, email) => find(name, email) || best.get(norm(name)) || pretty(name),
    };
  }
  const DAY = 86400000;
  const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
  const addDays = (iso, n) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
  const overdueDays = (t, today) => (t.due && t.due < today ? daysBetween(t.due, today) : 0);
  const bucketOf = (days) => (days <= 0 ? "" : days <= 3 ? "d1" : days <= 14 ? "d4" : "d15");
  const isSoon = (t, today) => !!t.due && t.due >= today && t.due <= addDays(today, 3);
  const isStale = (t, today, n) => !!t.up && daysBetween(t.up, today) >= n;
  function stats(list, today, staleDays) {
    const s = { open: list.length, overdue: 0, d1: 0, d4: 0, d15: 0, soon: 0, blocked: 0, stale: 0, unassigned: 0 };
    for (const t of list) {
      const b = bucketOf(overdueDays(t, today));
      if (b) { s.overdue++; s[b]++; }
      if (isSoon(t, today)) s.soon++;
      if (t.bl) s.blocked++;
      if (isStale(t, today, staleDays)) s.stale++;
      if (!t.a) s.unassigned++;
    }
    return s;
  }
  function filterTasks(list, f, today) {
    const q = (f.q || "").toLowerCase();
    const test = {
      all: () => true, late: (t) => overdueDays(t, today) > 0, soon: (t) => isSoon(t, today), blocked: (t) => t.bl,
      stale: (t) => isStale(t, today, f.staleDays), d1: (t) => bucketOf(overdueDays(t, today)) === "d1",
      d4: (t) => bucketOf(overdueDays(t, today)) === "d4", d15: (t) => bucketOf(overdueDays(t, today)) === "d15",
    }[f.view || "all"];
    return list
      .filter((t) => test(t) && (f.scope === "unassigned" ? !t.a : f.scope === "assigned" ? !!t.a : true) && (!f.who || t.a === f.who) && (!q || (t.k + " " + t.s).toLowerCase().includes(q)))
      .sort((x, y) => (x.due || "9999").localeCompare(y.due || "9999") || x.k.localeCompare(y.k));
  }
  const csvCell = (v) => {
    let s = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // spreadsheets must not run Jira text as a formula
    return '"' + s.replace(/"/g, '""') + '"';
  };
  function toCsv(list, today, staleDays, site) {
    const head = ["Key", "Summary", "Status", "Assignee", "Due", "Days overdue", "Last update", "Blocked", "Stale", "Link"];
    const rows = list.map((t) => [t.k, t.s, t.st, t.a || "Unassigned", t.due, overdueDays(t, today) || "", t.up, t.bl ? "yes" : "", isStale(t, today, staleDays) ? "yes" : "", site + "/browse/" + t.k]);
    return "\ufeff" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  }
  function digest(data, staleDays) {
    const today = data.today, out = ["Squads morning digest, " + today];
    const line = (t) => "  - " + t.k + " (" + (t.a || "Unassigned") + ")" + (overdueDays(t, today) ? " " + overdueDays(t, today) + "d overdue" : "") + ": " + t.s + " " + data.site + "/browse/" + t.k;
    for (const q of data.squads.filter((x) => x.key)) {
      if (q.error) { out.push("", q.name + " (" + q.key + "): could not load"); continue; }
      const list = data.tasks[q.key] || [], s = stats(list, today, staleDays);
      out.push("", q.name + " (" + q.key + "): " + s.open + " open, " + s.overdue + " overdue (1-3d: " + s.d1 + ", 4-14d: " + s.d4 + ", over 14d: " + s.d15 + "), " + s.blocked + " blocked, " + s.stale + " stale, " + s.unassigned + " unassigned");
      const leave = data.leave.squads[q.name];
      if (leave) leave.flags.forEach((f) => out.push("  ! " + f));
      const late = filterTasks(list, { view: "late" }, today);
      if (late.length) out.push(" Most overdue:", ...late.slice(0, 5).map(line));
      const blocked = filterTasks(list, { view: "blocked" }, today);
      if (blocked.length) out.push(" Blocked:", ...blocked.slice(0, 5).map(line));
      const stale = filterTasks(list, { view: "stale", staleDays }, today).sort((a, b) => a.up.localeCompare(b.up));
      if (stale.length) out.push(" Stale (oldest update first):", ...stale.slice(0, 3).map(line));
    }
    const unmapped = data.squads.filter((x) => !x.key).map((x) => x.name);
    if (unmapped.length) out.push("", "No Jira project set: " + unmapped.join(", "));
    if (data.leave.state !== "ok") out.push("", "Leave data not included.");
    return out.join("\n");
  }
  function draftText(d) {
    const head = d.type === "overtime" ? "Overtime on " + d.key : "Update on " + d.key;
    const out = [head + (d.summary ? " - " + d.summary : "")];
    if (d.date) out.push("Date: " + d.date);
    if (d.type === "overtime" && d.hours) out.push("Hours: " + d.hours);
    if (d.note) out.push("", d.note.trim());
    return out.join("\n");
  }
  // Squad view address, e.g. #s1?filter=overdue&aging=over-14d. Without a filter: assigned, overdue (the default view).
  const AGING = { "1-3d": "d1", "4-14d": "d4", "over-14d": "d15" };
  const FILTERS = { overdue: "late", soon: "soon", blocked: "blocked", stale: "stale", all: "all" };
  function parseSquadHash(hash) {
    const m = String(hash).match(/^#s([0-7])(?:\?(.*))?$/);
    if (!m) return null;
    const p = new URLSearchParams(m[2] || "");
    const filter = Object.hasOwn(FILTERS, p.get("filter")) ? p.get("filter") : "";
    const aging = filter === "overdue" && Object.hasOwn(AGING, p.get("aging")) ? p.get("aging") : "";
    // A filtered address without a scope means all tasks, so the rows match the card's count.
    const scope = ["all", "assigned", "unassigned"].includes(p.get("scope")) ? p.get("scope") : filter ? "all" : "assigned";
    const days = Math.floor(Number(p.get("days"))) || 0;
    return { i: Number(m[1]), view: aging ? AGING[aging] : FILTERS[filter] || "late", scope, who: p.get("who") || "", q: p.get("q") || "", days: days > 0 ? days : 0, filtered: !!filter };
  }
  function squadHash(i, st) {
    const view = st.view || "late", scope = st.scope || "all";
    if (view === "late" && scope === "assigned" && !st.who && !st.q && !st.days) return "#s" + i;
    const aging = Object.keys(AGING).find((k) => AGING[k] === view);
    const p = new URLSearchParams({ filter: aging ? "overdue" : Object.keys(FILTERS).find((k) => FILTERS[k] === view) });
    if (aging) p.set("aging", aging);
    if (scope !== "all") p.set("scope", scope);
    for (const k of ["who", "q", "days"]) if (st[k]) p.set(k, st[k]);
    return "#s" + i + "?" + p;
  }
  return { parseSquadHash, squadHash, norm, pretty, makeResolver, daysBetween, addDays, overdueDays, bucketOf, isSoon, isStale, stats, filterTasks, csvCell, toCsv, digest, draftText };
}
const C = core();

// ---------- Settings ----------
const KEY_RE = /^[A-Z][A-Z0-9_]{1,19}$/;
function loadConfig(env = process.env, dir = __dirname) {
  const file = env.SQUADS_CONFIG || path.join(dir, "squads-config.json");
  let raw = {};
  if (fs.existsSync(file)) {
    try { raw = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\ufeff/, "")); } catch (e) { throw new Error(`${file} is not valid JSON: ${e.message}`); }
  } else if (env.SQUADS_CONFIG) throw new Error(`Config file not found: ${file}`);
  const allowed = ["squads", "aliases", "staleDays", "cacheMinutes", "supabaseUrl"];
  for (const k of Object.keys(raw)) if (!allowed.includes(k)) throw new Error(`Unknown setting "${k}" in the config. Allowed: ${allowed.join(", ")}. Tokens and keys must not be stored in it.`);
  const squads = DEFAULT_SQUADS.map((s) => ({ ...s }));
  const apply = (name, value) => {
    const squad = squads.find((s) => C.norm(s.name) === C.norm(name));
    if (!squad) throw new Error(`Unknown squad "${name}". Squads: ${squads.map((s) => s.name).join(", ")}`);
    const v = typeof value === "string" ? { key: value } : value || {};
    if (v.key !== undefined) {
      const key = String(v.key).trim().toUpperCase();
      if (key && !KEY_RE.test(key)) throw new Error(`"${v.key}" is not a Jira project key (squad ${squad.name})`);
      squad.key = key;
    }
    for (const f of ["focal", "replacement"]) if (v[f]) squad[f] = String(v[f]);
    if (v.members !== undefined) {
      if (!Number.isInteger(v.members) || v.members < 1) throw new Error(`members for ${squad.name} must be a whole number above 0`);
      squad.members = v.members;
    }
  };
  for (const [name, value] of Object.entries(raw.squads || {})) apply(name, value);
  // Or from the environment: SQUAD_KEYS="Bill Payment=BP25;KSA=KSA"
  for (const pair of (env.SQUAD_KEYS || "").split(";").filter((p) => p.trim())) {
    const i = pair.indexOf("=");
    if (i < 0) throw new Error(`SQUAD_KEYS entry "${pair}" should look like "KSA=ABC"`);
    apply(pair.slice(0, i), pair.slice(i + 1));
  }
  const aliases = raw.aliases || {};
  for (const [name, list] of Object.entries(aliases)) if (!Array.isArray(list)) throw new Error(`aliases["${name}"] must be a list of names or emails`);
  const number = (v, fallback, name) => {
    const n = v === undefined || v === "" ? fallback : Number(v);
    if (!(n >= 1)) throw new Error(`${name} must be a number of at least 1`);
    return n;
  };
  return {
    squads, aliases,
    staleDays: number(env.STALE_DAYS ?? raw.staleDays, 14, "staleDays"),
    cacheMinutes: number(raw.cacheMinutes, 5, "cacheMinutes"),
    supabaseUrl: env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || raw.supabaseUrl || "",
  };
}
const localOrHttps = (url) => /^https:\/\//.test(url) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url);
const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// ---------- Jira (GET only) ----------
function jiraClient(site, auth, fetchImpl = fetch) {
  const get = async (p) => {
    const r = await fetchImpl(site + p, { headers: { Authorization: auth, Accept: "application/json" } });
    if (!r.ok) throw new Error(`Jira answered HTTP ${r.status}`);
    return r.json();
  };
  const search = async (jql, fields) => {
    const out = [];
    let token;
    do {
      const page = await get(`/rest/api/3/search/jql?${new URLSearchParams({ jql, fields, maxResults: "100", ...(token && { nextPageToken: token }) })}`);
      out.push(...(page.issues || []));
      token = page.nextPageToken;
    } while (token);
    return out;
  };
  return { get, search };
}

// ---------- Leave app (optional, GET only) ----------
async function readLeave(url, key, today, fetchImpl = fetch) {
  const table = async (name, query) => {
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
      const r = await fetchImpl(`${url.replace(/\/+$/, "")}/rest/v1/${name}?${query}&order=id&limit=1000&offset=${offset}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
      if (!r.ok) throw new Error(`Leave app answered HTTP ${r.status} for ${name}`);
      const page = await r.json();
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  };
  const [employees, leaves, squads] = await Promise.all([
    table("employees", "select=id,name,email,active,squad_id"),
    table("leaves", `select=id,employee_id,start_date,end_date,duration_type,status&status=eq.Approved&start_date=lte.${today}&end_date=gte.${today}`),
    table("squads", "select=id,name"),
  ]);
  return { employees, leaves, squads };
}

/** Focal out / both out / overdue while on leave, per squad, for today. Hourly permissions don't count as out. */
function leaveFlags(raw, squads, tasks, resolver, today) {
  const people = raw.employees.filter((e) => e.active).map((e) => ({ ...e, who: resolver.resolve(e.name, e.email) }));
  const until = new Map();
  for (const l of raw.leaves) {
    if (l.status !== "Approved" || l.duration_type === "hourly" || l.start_date > today || l.end_date < today) continue;
    const p = people.find((e) => e.id === l.employee_id);
    if (p) until.set(p.who, l.end_date);
  }
  const all = [...new Map(Object.values(tasks).flat().map((t) => [t.k, t])).values()];
  const out = {};
  for (const squad of squads) {
    const focal = resolver.resolve(squad.focal), replacement = resolver.resolve(squad.replacement);
    const appSquad = raw.squads.find((s) => C.norm(s.name) === C.norm(squad.name));
    const members = appSquad ? people.filter((p) => p.squad_id === appSquad.id).map((p) => p.who) : [];
    const flags = [];
    const missing = [focal, replacement].filter((n) => !people.some((p) => p.who === n));
    if (until.has(focal) && until.has(replacement)) flags.push(`Both out: ${focal} and ${replacement}`);
    else if (until.has(focal)) flags.push(`Focal out: ${focal} until ${until.get(focal)}; replacement ${replacement}`);
    for (const who of new Set([focal, replacement, ...members])) {
      if (!until.has(who)) continue;
      const late = all.filter((t) => t.a === who && C.overdueDays(t, today));
      if (late.length) flags.push(`${who} is on leave and owns ${late.length} overdue: ${late.slice(0, 5).map((t) => t.k).join(", ")}${late.length > 5 ? "…" : ""}`);
    }
    out[squad.name] = { flags, missing, members: members.length };
  }
  return out;
}

// ---------- One snapshot of everything the page shows ----------
async function buildSnapshot({ jira, site, config, leave, previous, now = new Date(), log = () => {} }) {
  await jira.get("/rest/api/3/myself"); // a revoked token can make searches return nothing instead of failing
  let flagged = "";
  try { flagged = (await jira.get("/rest/api/3/field")).find((f) => f.name === "Flagged")?.id || ""; } catch {}
  const raw = {}, errors = {};
  const keys = [...new Set(config.squads.map((s) => s.key).filter(Boolean))];
  for (const key of keys) {
    try {
      raw[key] = await jira.search(`project = "${key}" AND statusCategory != Done`, ["summary", "status", "assignee", "duedate", "updated", "labels", flagged].filter(Boolean).join(","));
      log(`  ${key}: ${raw[key].length} open tasks`);
    } catch (e) {
      if (previous?.tasks[key]) throw new Error(`${key}: ${e.message}`); // keep the last good data instead
      errors[key] = e.message;
      log(`  ${key}: ${e.message}`);
    }
  }
  if (keys.length && Object.keys(errors).length === keys.length) throw new Error(`No project could be loaded: ${Object.values(errors)[0]}`);
  let sprintRaw = [];
  try { sprintRaw = await jira.search('project = "MICRO" AND sprint in openSprints() AND assignee IS NOT EMPTY', "status,assignee"); } catch (e) { if (previous) throw new Error(`MICRO sprint: ${e.message}`); log(`  MICRO sprint: ${e.message}`); }

  const resolver = C.makeResolver(config.aliases, config.squads.flatMap((s) => [s.focal, s.replacement]));
  const assignees = [...Object.values(raw).flat(), ...sprintRaw].map((i) => i.fields.assignee).filter(Boolean);
  assignees.forEach((a) => resolver.see(a.displayName));
  const emails = new Map(assignees.filter((a) => a.emailAddress).map((a) => [a.emailAddress.toLowerCase(), a.displayName]));
  const who = (a) => (a ? resolver.resolve(a.displayName, a.emailAddress) : "");
  const tasks = {};
  for (const [key, list] of Object.entries(raw))
    tasks[key] = list.map((i) => {
      const f = i.fields, status = f.status?.name || "";
      return {
        k: i.key, s: f.summary || "", st: status, a: who(f.assignee), due: f.duedate || "", up: (f.updated || "").slice(0, 10),
        bl: /block|\bhold\b|impediment/i.test(status) || (f.labels || []).some((l) => /^blocked$/i.test(l)) || !!(flagged && f[flagged]?.length),
      };
    });

  const today = day(now);
  let leaveData = { state: "off", message: "", squads: {} };
  if (leave) {
    try {
      const rows = await readLeave(leave.url, leave.key, today, leave.fetch);
      // The same person can have a different spelling in the leave app: go through their Jira email first.
      rows.employees = rows.employees.map((e) => ({ ...e, name: emails.get(String(e.email || "").toLowerCase()) || e.name }));
      leaveData = { state: "ok", message: "", squads: leaveFlags(rows, config.squads, tasks, resolver, today) };
    } catch (e) {
      leaveData = { state: "error", message: e.message, squads: {} };
    }
  }
  return {
    site, today, syncedAt: Date.now(), ttlMs: config.cacheMinutes * 60000, staleDays: config.staleDays,
    squads: config.squads.map((s) => ({ ...s, focal: resolver.resolve(s.focal), replacement: resolver.resolve(s.replacement), error: errors[s.key] || "" })),
    tasks, sprint: sprintRaw.map((i) => [who(i.fields.assignee), i.fields.status?.statusCategory?.key || ""]), leave: leaveData,
  };
}

// ---------- The page (this function runs in the browser) ----------
function client(C) {
  const main = document.getElementById("m"), note = document.getElementById("note"), bar = document.getElementById("sync"), button = document.getElementById("refresh");
  let D = null, offset = 0, error = "", busy = false;
  const view = { staleDays: 14 }, watched = { view: "blocked", who: "", q: "" };
  const e = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const link = (k) => `<a href="${e(D.site)}/browse/${e(k)}" target="_blank" rel="noopener">${e(k)}</a>`;
  const table = (head, rows) => `<table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("") || `<tr><td class="muted">None</td></tr>`}</table>`;
  const red = (n) => (n ? `<span class="red">${n}</span>` : "0");
  // A count that opens the squad's task table with the matching filter.
  const days = () => (view.staleDays !== D.staleDays ? view.staleDays : 0);
  const to = (i, v, text, cls, scope = "all") => `<a class="metric ${cls || ""}" href="${e(C.squadHash(i, { view: v, scope, days: days() }))}">${text}</a>`;
  const aging = (i, s) => [["d1", "1–3d", s.d1], ["d4", "4–14d", s.d4], ["d15", "over 14d", s.d15]].map(([v, label, n]) => to(i, v, `${label}: ${n}`, "chip")).join(" ");
  const list = (key) => D.tasks[key] || [];
  const flagsOf = (name) => (D.leave.squads[name]?.flags || []).map((f) => `<div class="flag">${e(f)}</div>`).join("");

  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function copy(text, button) {
    try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; }
    catch { const box = document.getElementById("fallback"); box.hidden = false; box.value = text; box.select(); button.textContent = "Select and copy below"; }
  }

  function overview() {
    const active = D.squads.filter((q) => q.key && !q.error);
    const compare = active.map((q) => {
      const s = C.stats(list(q.key), D.today, view.staleDays), fromApp = D.leave.squads[q.name]?.members;
      const distinct = new Set(list(q.key).map((t) => t.a).filter(Boolean)).size;
      const members = q.members || fromApp || distinct;
      const source = q.members ? "config" : fromApp ? "leave app" : members === 1 ? "person with open tasks" : "people with open tasks";
      const percent = s.open ? Math.round((100 * s.unassigned) / s.open) : 0;
      return [`<a href="#s${D.squads.indexOf(q)}">${e(q.key)}</a>`, s.open, red(s.overdue), `<span class="meter"><i style="width:${percent}%"></i></span> ${percent}%`,
        `${members ? (s.overdue / members).toFixed(2) : "–"} <span class="muted">(${members} ${source})</span>`];
    });
    const cards = D.squads.map((q, i) => {
      const head = `<h3>${q.key ? `<a href="#s${i}">${e(q.name)}</a>` : e(q.name)}</h3><div class="muted">Focal: ${e(q.focal)}<br>Replacement: ${e(q.replacement)}</div>`;
      if (!q.key) return `<div class="card">${head}<p>Jira project not set yet</p>${flagsOf(q.name)}</div>`;
      if (q.error) return `<div class="card">${head}<p class="red">${e(q.key)}: ${e(q.error)}</p>${flagsOf(q.name)}</div>`;
      const s = C.stats(list(q.key), D.today, view.staleDays);
      return `<div class="card">${head}<p><b>${s.open}</b> open · ${to(i, "late", `${s.overdue} overdue`, s.overdue ? "red" : "")} · ${s.soon} due in 3 days</p><p>${aging(i, s)}</p>
        <p class="muted">${to(i, "blocked", `${s.blocked} blocked`)} · ${to(i, "stale", `${s.stale} stale`)}</p><a class="sub metric" href="${e(C.squadHash(i, { view: "all", scope: "unassigned", days: days() }))}">${s.unassigned} unassigned</a>${flagsOf(q.name)}</div>`;
    });
    main.innerHTML = `<div class="card"><h3>Squad comparison</h3>${table(["Project", "Open", "Overdue", "Unassigned %", "Overdue per member"], compare)}</div>
      <p><button id="digest">Copy Morning Digest</button> <a href="#watch">Blocked &amp; stale watchlist</a> · <a href="#micro">MICRO sprint</a> · <a href="#draft">Notes &amp; overtime</a></p>
      <textarea id="fallback" rows="10" hidden></textarea><div class="grid">${cards.join("")}</div>`;
    document.getElementById("digest").onclick = (ev) => copy(C.digest(D, view.staleDays), ev.target);
  }

  // Filterable task table, used by the squad views and the watchlist.
  function taskPanel(box, all, views, key, st, changed) {
    const names = [...new Set(all.map((t) => t.a).filter(Boolean))].sort();
    if (!names.includes(st.who)) st.who = "";
    if (!views.includes(st.view)) st.view = views[0];
    const labels = { late: "Overdue", d1: "Overdue 1–3 days", d4: "Overdue 4–14 days", d15: "Overdue over 14 days", soon: "Due in 3 days", blocked: "Blocked", stale: "Stale", all: "All open" };
    box.innerHTML = `<div class="quick">${views.map((v) => `<button type="button" data-v="${v}">${labels[v]}</button>`).join("")}</div>
      <select id="who"><option value="">Everyone</option>${names.map((n) => `<option>${e(n)}</option>`).join("")}</select>
      <input id="q" placeholder="Search key or summary"> <label>Stale after <input id="days" type="number" min="1" style="width:60px"> days</label>
      <button id="csv">Download CSV</button><div id="r"></div>`;
    const who = box.querySelector("#who"), q = box.querySelector("#q"), days = box.querySelector("#days");
    who.value = st.who; q.value = st.q; days.value = view.staleDays;
    who.hidden = !names.length;
    let shown = [];
    const draw = () => {
      box.querySelectorAll(".quick button").forEach((b) => { b.classList.toggle("on", b.dataset.v === st.view); b.setAttribute("aria-pressed", b.dataset.v === st.view); });
      shown = C.filterTasks(all, { view: st.view, who: st.who, q: st.q, staleDays: view.staleDays, scope: "all" }, D.today); // the caller already chose the tasks
      box.querySelector("#r").innerHTML = `<p class="muted">${shown.length} tasks${shown.length > 200 ? ", first 200 shown (CSV has all)" : ""}</p>` +
        table(["Key", "Summary", "Status", "Assignee", "Due", "Updated", ""], shown.slice(0, 200).map((t) => [link(t.k), e(t.s),
          `${e(t.st)}${t.bl ? ' <span class="chip red">blocked</span>' : ""}`, e(t.a || "Unassigned"),
          `<span class="${C.overdueDays(t, D.today) ? "red" : ""}">${t.due || "–"}</span>`, t.up, `<a href="#draft-${e(t.k)}">note</a>`]));
    };
    box.querySelectorAll(".quick button").forEach((b) => (b.onclick = () => { st.view = b.dataset.v; changed(true); draw(); }));
    who.onchange = () => { st.who = who.value; changed(true); draw(); };
    q.oninput = () => { st.q = q.value; changed(false); draw(); };
    days.onchange = () => { view.staleDays = Math.max(1, Math.floor(Number(days.value)) || D.staleDays); days.value = view.staleDays; changed(false); draw(); };
    box.querySelector("#csv").onclick = () => download(`tasks-${key || "watchlist"}-${st.view}-${D.today}.csv`, C.toCsv(shown, D.today, view.staleDays, D.site), "text/csv;charset=utf-8");
    draw();
  }

  function squad(st) {
    const i = st.i, q = D.squads[i];
    if (!q || !q.key) return overview();
    view.staleDays = st.days || D.staleDays;
    const all = list(q.key), s = C.stats(all, D.today, view.staleDays), by = new Map();
    for (const t of all) if (t.a) (by.get(t.a) || by.set(t.a, []).get(t.a)).push(t);
    for (const n of [q.focal, q.replacement]) if (!by.has(n)) by.set(n, []);
    const role = (n) => (n === q.focal ? "focal" : n === q.replacement ? "replacement" : "");
    const person = (n) => { const x = by.get(n); return x.length ? `${e(n)}: ${x.length} open, ${C.stats(x, D.today, view.staleDays).overdue} overdue` : `${e(n)}: no open task under this name (add an alias if Jira spells it differently)`; };
    const rows = [...by].sort((a, b) => b[1].length - a[1].length).map(([n, x]) => {
      const c = C.stats(x, D.today, view.staleDays);
      return [`${e(n)}${role(n) ? ` <span class="chip">${role(n)}</span>` : ""}`, c.open, red(c.overdue), c.d1, c.d4, c.d15, c.soon, c.blocked, c.stale];
    });
    main.innerHTML = `<p><a href="#">← All squads</a></p><div class="card"><h2>${e(q.name)} (${e(q.key)})</h2>${q.error ? `<p class="red">${e(q.error)}</p>` : ""}
        <p><b>${s.open}</b> open · ${s.overdue} overdue · ${s.soon} due in 3 days · ${s.blocked} blocked · ${s.stale} stale</p><p>Overdue age: ${aging(i, s)}</p>
        <p>Focal: ${person(q.focal)}<br>Replacement: ${person(q.replacement)}</p>${flagsOf(q.name)}</div>
      <div class="card"><h3>Workload by assignee</h3>${table(["Assignee", "Open", "Overdue", "1–3d", "4–14d", "over 14d", "Due soon", "Blocked", "Stale"], rows)}</div>
      <div class="card" id="tasks"><div class="tabs">${[["all", "All tasks", s.open], ["assigned", "Assigned", s.open - s.unassigned], ["unassigned", "Unassigned", s.unassigned]]
        .map(([v, label, n]) => `<button type="button" data-s="${v}">${label} (${n})</button>`).join("")}</div><div id="panel"></div></div>`;
    const tabs = main.querySelectorAll(".tabs button");
    // Clicks add a history entry (back/forward steps through them); typing only updates the current one.
    const changed = (push) => {
      st.days = days();
      const hash = C.squadHash(i, st);
      if (hash !== location.hash) history[push ? "pushState" : "replaceState"](null, "", hash);
    };
    const draw = () => {
      tabs.forEach((b) => { b.classList.toggle("on", b.dataset.s === st.scope); b.setAttribute("aria-pressed", b.dataset.s === st.scope); });
      const scoped = all.filter((t) => st.scope === "all" || (st.scope === "unassigned" ? !t.a : !!t.a));
      taskPanel(document.getElementById("panel"), scoped, ["late", "d1", "d4", "d15", "soon", "blocked", "stale", "all"], q.key, st, changed);
    };
    tabs.forEach((b) => (b.onclick = () => { st.scope = b.dataset.s; st.who = ""; changed(true); draw(); }));
    draw();
  }

  function watch() {
    const all = [...new Map(Object.values(D.tasks).flat().map((t) => [t.k, t])).values()];
    main.innerHTML = `<p><a href="#">← All squads</a></p><div class="card"><h2>Blocked &amp; stale watchlist</h2><p class="muted">Blocked: status containing “block” or “hold”, a “blocked” label, or flagged in Jira. Stale: no update for the number of days below. Includes unassigned tasks.</p><div id="panel"></div></div>`;
    taskPanel(document.getElementById("panel"), all, ["blocked", "stale"], "", watched, () => {});
  }

  function micro() {
    const by = {};
    for (const [a, s] of D.sprint) (by[a] ||= { new: 0, indeterminate: 0, done: 0 })[s === "new" || s === "done" ? s : "indeterminate"]++;
    const total = (v) => v.new + v.indeterminate + v.done, rows = Object.entries(by).sort((a, b) => total(b[1]) - total(a[1])), max = Math.max(1, ...rows.map((r) => total(r[1])));
    main.innerHTML = `<p><a href="#">← All squads</a></p><div class="card"><h2>MICRO open sprint: assigned tasks</h2><p class="muted">Grey: to do · blue: in progress · green: done</p>${table(["Assignee", "Tasks", "Total"],
      rows.map(([a, v]) => [e(a), `<div class="bar" style="width:${(300 * total(v)) / max}px"><i style="flex:${v.new};background:#bbb"></i><i style="flex:${v.indeterminate};background:#00adc6"></i><i style="flex:${v.done};background:#2e9d4e"></i></div>`, total(v)]))}</div>`;
  }

  function draft(key) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem("squads-drafts") || "{}"); } catch {}
    const find = (k) => Object.values(D.tasks).flat().find((t) => t.k === k);
    main.innerHTML = `<p><a href="#">← All squads</a></p><div class="card"><h2>Notes &amp; overtime draft</h2><p class="muted">Kept only in this browser. Nothing is sent to Jira: copy the text into the issue yourself.</p>
      <p><label>Task key <input id="k" placeholder="FSR-123"></label> <label>Type <select id="t"><option value="comment">Comment</option><option value="overtime">Overtime</option></select></label>
      <label>Date <input id="d" type="date"></label> <label>Hours <input id="h" type="number" min="0" step="0.5" style="width:70px"></label></p>
      <p id="info"></p><textarea id="n" rows="4" placeholder="What was done, what is needed"></textarea><h3>Preview</h3><pre id="p"></pre>
      <p><button id="copy">Copy</button> <button id="export">Export .txt</button> <button id="clear">Delete this draft</button></p><textarea id="fallback" rows="6" hidden></textarea></div>`;
    const $ = (id) => document.getElementById(id);
    const read = () => ({ key: $("k").value.trim().toUpperCase(), type: $("t").value, date: $("d").value, hours: $("h").value, note: $("n").value });
    const valid = (k) => /^[A-Z][A-Z0-9_]+-\d+$/.test(k);
    const show = () => {
      const d = read(), t = find(d.key);
      d.summary = t?.s;
      $("info").innerHTML = valid(d.key) ? `${link(d.key)} ${t ? e(t.s) : '<span class="muted">not among the loaded open tasks</span>'}` : '<span class="muted">Enter a task key</span>';
      $("p").textContent = valid(d.key) ? C.draftText(d) : "";
      return d;
    };
    const store = () => { try { localStorage.setItem("squads-drafts", JSON.stringify(saved)); } catch {} };
    const fill = (k) => { const d = saved[k] || {}; $("t").value = d.type || "comment"; $("d").value = d.date || D.today; $("h").value = d.hours || ""; $("n").value = d.note || ""; show(); };
    $("k").value = key;
    fill(key);
    $("k").oninput = () => fill(read().key);
    for (const id of ["t", "d", "h", "n"]) $(id).oninput = () => { const d = show(); if (valid(d.key)) { saved[d.key] = { type: d.type, date: d.date, hours: d.hours, note: d.note }; store(); } };
    $("copy").onclick = (ev) => { if ($("p").textContent) copy($("p").textContent, ev.target); };
    $("export").onclick = () => { if ($("p").textContent) download(`draft-${read().key}.txt`, $("p").textContent, "text/plain;charset=utf-8"); };
    $("clear").onclick = () => { delete saved[read().key]; store(); fill(read().key); };
  }

  function show(scroll) {
    if (!D) return;
    const h = location.hash, s = C.parseSquadHash(h), d = h.match(/^#draft(?:-(.+))?$/);
    note.textContent = "Live Jira tasks. " + (D.leave.state === "ok" ? "Leave flags come from the leave app (approved leave, today)." : D.leave.state === "error" ? "Leave data could not be read (" + D.leave.message + "), so no leave status or leave flags are shown." : "Leave data is not connected, so no leave status or leave flags are shown.") + " Contains company data.";
    s ? squad(s) : d ? draft(d[1] || "") : h === "#watch" ? watch() : h === "#micro" ? micro() : overview();
    const tasks = document.getElementById("tasks");
    if (scroll && s?.filtered && tasks) tasks.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  const span = (ms) => `${Math.floor(ms / 60000)}m ${Math.floor(ms / 1000) % 60}s`;
  function status() {
    if (!D) { bar.textContent = error || "Loading…"; return; }
    const age = Math.max(0, Date.now() + offset - D.syncedAt);
    bar.textContent = `Last sync: ${new Date(D.syncedAt).toLocaleString()} · cache age ${span(age)} of ${span(D.ttlMs)}${age >= D.ttlMs ? " (expired: refresh for newer data)" : ""}${error ? " · " + error : ""}`;
  }
  async function load(force) {
    if (busy) return;
    busy = true; button.disabled = true; button.textContent = force ? "Refreshing…" : "Loading…";
    let first = false;
    try {
      const r = await fetch(force ? "/api/refresh" : "/api/data", force ? { method: "POST", headers: { "X-Squads": "1" } } : {});
      const body = await r.json();
      if (body.data) {
        first = !D;
        D = body.data; offset = body.serverNow - Date.now();
        if (first) view.staleDays = D.staleDays;
      }
      error = body.error ? "Refresh failed (" + body.error + "); showing the last good data" : "";
      show(first); // only scroll on page load, not on refresh
    } catch { error = "Cannot reach the script. Is its window still open?"; }
    busy = false; button.disabled = false; button.textContent = "Refresh now"; status();
  }
  button.onclick = () => load(true);
  history.scrollRestoration = "manual";
  addEventListener("hashchange", () => { scrollTo(0, 0); show(true); });
  setInterval(status, 1000);
  load(false);
}

const STYLE = `body{margin:0;font:14px/1.45 system-ui,sans-serif;background:#fdfbfb;color:#111}header{background:#00adc6;padding:12px 16px;display:flex;gap:16px;flex-wrap:wrap;align-items:center}header a{color:#111;text-decoration:none;font-weight:700;font-size:18px}
main{max-width:1150px;margin:auto;padding:16px}.note{background:#f8e2d6;padding:8px 16px;font-weight:600}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.card{background:#fff;border:1px solid #e8e8e8;border-radius:10px;padding:14px;margin-bottom:14px;overflow-x:auto}.grid .card{margin:0}h2,h3{margin:0 0 8px;color:#003a5d}.red{color:#c00012;font-weight:700}.muted{color:#666}
table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:5px 8px;border-bottom:1px solid #eee;vertical-align:top}select,input,button,textarea{font:inherit;padding:5px;margin:0 8px 8px 0}button{cursor:pointer}textarea{width:100%;box-sizing:border-box}pre{background:#f5f5f5;padding:10px;white-space:pre-wrap}
.chip{display:inline-block;border:1px solid #ddd;border-radius:12px;padding:0 8px;margin:0 4px 2px 0;font-size:12px}.sub{display:block;background:#f5f5f5;border-radius:6px;padding:6px 8px;margin-top:6px}.flag{color:#c00012;font-weight:700;margin-top:6px}
a.metric{cursor:pointer;color:inherit;text-decoration:none;border-radius:4px}a.metric:hover{text-decoration:underline}a.metric.red{color:#c00012}a.chip:hover{border-color:#003a5d;background:#eef6f8}
a.chip.metric{border-radius:12px}a:focus-visible,button:focus-visible{outline:2px solid #003a5d;outline-offset:2px}a.sub.metric{color:#0000ee}#tasks{scroll-margin-top:8px}
button.on{background:#003a5d;color:#fff}.meter{display:inline-block;width:80px;height:8px;background:#eee}.meter i{display:block;height:8px;background:#00adc6}.bar{display:flex;height:14px;min-width:4px}.bar i{display:block;height:14px}`;
const page = () => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Squads Dashboard - live</title><style>${STYLE}</style></head>
<body><header><a href="#">Squads Dashboard</a><button id="refresh">Refresh now</button><span id="sync">Loading…</span></header><div class="note" id="note">Loading…</div><main id="m"></main>
<script>(${client.toString()})((${core.toString()})());</script></body></html>`;

// ---------- Local web server ----------
function createApp({ load, first, log = () => {} }) {
  let data = first, busy = null;
  const refresh = () =>
    (busy ??= load(data).then((d) => { data = d; return ""; }).catch((e) => { log(e.message); return e.message; }).finally(() => (busy = null)));
  return http.createServer(async (req, res) => {
    const send = (code, type, body) => res.writeHead(code, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }).end(body);
    // Only answer requests addressed to this computer.
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || "")) return send(403, "text/plain", "Forbidden");
    if (req.method === "GET" && req.url === "/") return send(200, "text/html", page());
    const force = req.method === "POST" && req.url === "/api/refresh";
    // The custom header stops other websites from triggering a refresh.
    if (force && req.headers["x-squads"] !== "1") return send(403, "text/plain", "Forbidden");
    if (force || (req.method === "GET" && req.url === "/api/data")) {
      const error = force || Date.now() - data.syncedAt >= data.ttlMs ? await refresh() : "";
      return send(200, "application/json", JSON.stringify({ data, serverNow: Date.now(), error }));
    }
    send(404, "text/plain", "Not found");
  });
}

const ask = (question, hidden) => new Promise((resolve) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write("\n"); resolve(answer.trim()); });
  if (hidden) rl._writeToOutput = () => {};
});

async function main() {
  const config = loadConfig();
  const site = (process.env.JIRA_SITE || DEFAULT_SITE).replace(/\/+$/, "");
  if (!localOrHttps(site)) throw new Error("JIRA_SITE must start with https://");
  const email = process.env.JIRA_ADMIN_EMAIL || (await ask("Your Atlassian email: "));
  const token = process.env.JIRA_API_TOKEN || (await ask("Jira API token (paste, then Enter; it stays hidden): ", true));
  const jira = jiraClient(site, `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`);
  try { await jira.get("/rest/api/3/myself"); } catch (e) {
    throw new Error(e.cause ? `Could not reach Jira (${e.cause.code || e.cause.message})` : `Jira sign-in failed (${e.message}). Check the email, and use a token without scopes.`);
  }
  let leave = null;
  if (config.supabaseUrl) {
    if (!localOrHttps(config.supabaseUrl)) throw new Error("The leave app (Supabase) URL must start with https://");
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || (await ask("Leave app service_role key (hidden; Enter to skip leave data): ", true));
    if (key) leave = { url: config.supabaseUrl, key };
  }
  console.log("Signed in. Loading tasks, this can take a minute...");
  const load = (previous) => buildSnapshot({ jira, site, config, leave, previous, log: console.log });
  const first = await load();
  if (first.leave.state === "error") console.log(`Leave data not shown: ${first.leave.message}`);
  const port = Number(process.env.PORT || 3000);
  createApp({ load, first, log: console.error })
    .on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${port} is busy. Stop the other program, then run this again.` : e.message); process.exit(1); })
    .listen(port, "localhost", () => console.log(`\nOpen http://localhost:${port}\nKeep this window open. Stop with Ctrl+C.`));
}

module.exports = { core, loadConfig, jiraClient, readLeave, leaveFlags, buildSnapshot, createApp, page };
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
