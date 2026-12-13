// Team Daily — static front end (GitHub Pages) + Supabase for data.
// No login: anyone with the link picks their name; the choice is remembered in this browser.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const app = document.getElementById("app");
const configured = /^https:\/\//.test(SUPABASE_URL) && !SUPABASE_ANON_KEY.startsWith("PASTE");
const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } }) : null;
const ME_KEY = "teamDaily.memberId";

const STATUSES = [["todo", "To do"], ["doing", "In progress"], ["done", "Done"]];
const PRIORITIES = [["high", "High"], ["normal", "Normal"], ["low", "Low"]];
const PRIO_RANK = { high: 0, normal: 1, low: 2 };

let me = null;          // my member row
let everyone = [];      // all members (active and hidden)
let flashMsg = null;

// ------------------------------------------------------------------ helpers
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const localISO = (d = new Date()) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const today = () => localISO();
const validDay = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || "") ? s : null);
const atNoon = (iso) => new Date(iso + "T12:00:00");
const addDays = (iso, n) => { const d = atNoon(iso); d.setDate(d.getDate() + n); return localISO(d); };
const prettyDay = (iso) => atNoon(iso).toLocaleDateString(undefined,
  { weekday: "short", year: "numeric", month: "short", day: "numeric" });
const isWeekend = (iso) => [0, 6].includes(atNoon(iso).getDay());
const timeOf = (ts) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const nameOf = (id) => everyone.find((p) => p.id === id)?.name ?? (id ? "Former member" : "Unassigned");
const members = () => everyone.filter((p) => p.active);
const formHtml = (name, inner, cls = "stack") => `<form data-form="${name}" class="${cls}">${inner}</form>`;

async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

function flash(text, kind = "ok") { flashMsg = { text, kind }; }
function takeFlash() {
  if (!flashMsg) return "";
  const html = `<div class="flash ${flashMsg.kind}">${esc(flashMsg.text)}</div>`;
  flashMsg = null;
  return html;
}

function route() {
  const [path, query] = location.hash.replace(/^#/, "").split("?");
  return { path: path && path.startsWith("/") ? path : "/today", params: new URLSearchParams(query || "") };
}
function go(hash) {
  if (location.hash === hash) render(); else location.hash = hash;
}

const sortRoutines = (rows) => [...rows].sort((a, b) =>
  (a.time_of_day === "") - (b.time_of_day === "") || a.time_of_day.localeCompare(b.time_of_day) || a.id - b.id);
const sortTasks = (rows) => [...rows].sort((a, b) =>
  (!a.due_date) - (!b.due_date) || (a.due_date || "").localeCompare(b.due_date || "") ||
  PRIO_RANK[a.priority] - PRIO_RANK[b.priority] || a.id - b.id);

const userOptions = (list, selected, blank) =>
  (blank ? `<option value="">${esc(blank)}</option>` : "") +
  list.map((u) => `<option value="${u.id}" ${u.id === selected ? "selected" : ""}>${esc(u.name)}</option>`).join("");
const prioOptions = (sel = "normal") =>
  PRIORITIES.map(([k, l]) => `<option value="${k}" ${k === sel ? "selected" : ""}>${l}</option>`).join("");

// ------------------------------------------------------------------ rendering
let renderSeq = 0;

async function render() {
  const seq = ++renderSeq;
  const paint = (html) => { if (seq === renderSeq) app.innerHTML = html; };
  if (!configured) return paint(viewNotConfigured());

  try {
    everyone = await q(sb.from("members").select("*").order("name"));
    const savedId = Number(localStorage.getItem(ME_KEY));
    me = everyone.find((p) => p.id === savedId && p.active) || null;
    if (!me) return paint(viewWhoAreYou());

    const { path, params } = route();
    const views = {
      "/today": viewToday, "/tasks": viewTasks, "/task": viewTaskEdit, "/history": viewHistory,
      "/routine": viewRoutine, "/team": viewTeam,
    };
    const body = await (views[path] || viewToday)(params);
    paint(shell(path, body));
  } catch (err) {
    console.error(err);
    paint(`<main class="narrow"><div class="card"><h1>Team Daily</h1>
      <div class="flash error">Could not load data: ${esc(err.message)}</div>
      <button data-action="refresh">Try again</button></div></main>`);
  }
}

function shell(path, body) {
  const link = (p, label) => `<a href="#${p}" class="${path === p ? "active" : ""}">${label}</a>`;
  const wide = path === "/tasks" ? "wide" : path === "/task" ? "narrow-top" : "";
  return `
  <header class="topbar">
    <a class="brand" href="#/today">Team Daily</a>
    <nav>${link("/today", "Today")}${link("/tasks", "Tasks")}${link("/history", "Work log")}${link("/routine", "Routine")}${link("/team", "Team")}<a href="followup.html">Task follow-up</a></nav>
    <div class="who"><span>👤 ${esc(me.name)}</span><button class="link" data-action="switchUser">Not you?</button></div>
  </header>
  <div id="update-pill" class="update-pill" hidden><button data-action="refresh">New updates · Refresh</button></div>
  <main class="${wide}">${takeFlash()}${body}</main>`;
}

function viewNotConfigured() {
  return `<main class="narrow"><div class="card"><h1>Almost ready</h1>
    <p>Open <code>config.js</code> and paste your Supabase <b>Project URL</b> and <b>publishable key</b>.</p></div></main>`;
}

function viewWhoAreYou() {
  const list = members();
  return `<main class="narrow"><div class="card">
    <h1>Team Daily</h1>
    <p class="muted">Daily routine, tasks and work log for our team.</p>
    ${takeFlash()}
    ${list.length ? `<h2>Who are you?</h2>
      <div class="pick-list">${list.map((u) =>
        `<button class="pick" data-action="pickMe" data-id="${u.id}">${esc(u.name)}</button>`).join("")}</div>
      <hr><h2>New here?</h2>` : `<h2>Add your name to start</h2>`}
    ${formHtml("join", `<input name="name" required placeholder="Your name, e.g. Bilguun" autocomplete="name">
      <button class="primary">Join the team</button>`)}
  </div></main>`;
}

// ------------------------------------------------------------------ Today
async function viewToday(params) {
  const day = validDay(params.get("d")) || today();
  const [routines, checks, myTasks, logs, openTasks] = await Promise.all([
    q(sb.from("routines").select("*").eq("active", true)),
    q(sb.from("routine_checks").select("routine_id,member_id").eq("day", day)),
    q(sb.from("tasks").select("*").eq("assignee_id", me.id).neq("status", "done")),
    q(sb.from("logs").select("*").eq("day", day).order("created_at")),
    q(sb.from("tasks").select("assignee_id").neq("status", "done")),
  ]);
  const checked = new Set(checks.map((c) => `${c.routine_id}:${c.member_id}`));
  const itemsFor = (uid) => sortRoutines(routines.filter((r) =>
    (!r.member_id || r.member_id === uid) && !(r.weekdays_only && isWeekend(day))));
  const mine = itemsFor(me.id);
  const doneCount = mine.filter((r) => checked.has(`${r.id}:${me.id}`)).length;
  const isToday = day === today();

  const routineHtml = mine.length ? `
    <div class="progress"><div style="width:${Math.round((100 * doneCount) / mine.length)}%"></div></div>
    <p class="muted">${doneCount} of ${mine.length} done</p>
    <ul class="checklist">${mine.map((r) => {
      const on = checked.has(`${r.id}:${me.id}`);
      return `<li><button class="check ${on ? "on" : ""}" aria-pressed="${on}" data-action="check"
        data-id="${r.id}" data-day="${day}" data-on="${on ? 1 : ""}">
        <span class="box"></span>${r.time_of_day ? `<span class="time">${esc(r.time_of_day)}</span>` : ""}
        <span>${esc(r.title)}</span></button></li>`;
    }).join("")}</ul>`
    : `<p class="muted">No routine items yet. <a href="#/routine">Set up the team routine</a>.</p>`;

  const byUser = {};
  for (const l of logs) (byUser[l.member_id] ||= []).push(l);
  const logHtml = Object.keys(byUser).length
    ? Object.entries(byUser).map(([uid, list]) => [Number(uid), list])
      .sort(([a], [b]) => nameOf(a).localeCompare(nameOf(b))).map(([uid, list]) => `
      <div class="log-group"><h3>${esc(nameOf(uid))}</h3>${list.map((l) => `
        <div class="log"><div class="log-text">${esc(l.content)}</div>
          <div class="log-meta">${timeOf(l.created_at)}
          ${l.member_id === me.id ? `<button class="link danger" data-action="deleteLog" data-id="${l.id}">delete</button>` : ""}
          </div></div>`).join("")}</div>`).join("")
    : `<p class="muted">No one has written a log for this day yet.</p>`;

  const teamRows = members().map((u) => {
    const items = itemsFor(u.id);
    const done = items.filter((r) => checked.has(`${r.id}:${u.id}`)).length;
    const open = openTasks.filter((t) => t.assignee_id === u.id).length;
    const wrote = Boolean(byUser[u.id]);
    return `<tr><td>${esc(u.name)}</td>
      <td>${items.length ? `${done}/${items.length}${done === items.length ? ` <span class="tag ok">done</span>` : ""}` : `<span class="muted">-</span>`}</td>
      <td><a href="#/tasks?user=${u.id}">${open}</a></td>
      <td>${wrote ? `<span class="tag ok">written</span>` : `<span class="tag warn">not yet</span>`}</td></tr>`;
  }).join("");

  return `
  <div class="day-nav">
    <a class="btn" href="#/today?d=${addDays(day, -1)}" aria-label="Previous day">&larr;</a>
    <h1>${prettyDay(day)}${isToday ? ` <span class="tag">Today</span>` : ""}</h1>
    <a class="btn" href="#/today?d=${addDays(day, 1)}" aria-label="Next day">&rarr;</a>
    ${isToday ? "" : `<a class="btn" href="#/today">Back to today</a>`}
  </div>
  <div class="grid">
    <section class="card"><h2>My daily routine</h2>${routineHtml}</section>
    <section class="card"><h2>My open tasks</h2>
      ${sortTasks(myTasks).map((t) => taskCard(t, false)).join("") || `<p class="muted">Nothing assigned to you. Nice.</p>`}
      <details class="add"><summary>+ Add task</summary>${taskForm()}</details>
    </section>
  </div>
  <section class="card"><h2>Work log</h2>
    ${formHtml("addLog", `<input type="hidden" name="day" value="${day}">
      <textarea name="content" rows="3" required placeholder="What did you work on? Any blockers?"></textarea>
      <div><button class="primary">Save to ${isToday ? "today" : day}</button></div>`)}
    <div class="logs">${logHtml}</div>
  </section>
  <section class="card"><h2>Team at a glance</h2>
    <table class="table"><thead><tr><th>Member</th><th>Routine</th><th>Open tasks</th><th>Work log</th></tr></thead>
    <tbody>${teamRows}</tbody></table>
  </section>`;
}

// ------------------------------------------------------------------ Tasks
function taskCard(t, showAssignee = true) {
  const overdue = t.due_date && t.status !== "done" && t.due_date < today();
  const meta = [
    showAssignee ? `<span>${esc(nameOf(t.assignee_id))}</span>` : "",
    t.due_date ? `<span class="${overdue ? "overdue" : ""}">Due ${esc(t.due_date)}</span>` : "",
    t.created_by && t.created_by !== t.assignee_id ? `<span>from ${esc(nameOf(t.created_by))}</span>` : "",
  ].join("");
  return `<div class="task prio-${esc(t.priority)}${overdue ? " is-overdue" : ""}">
    <div class="task-head"><a class="task-title" href="#/task?id=${t.id}">${esc(t.title)}</a>
      ${t.priority === "high" ? `<span class="tag high">High</span>` : ""}</div>
    ${t.description ? `<p class="task-desc">${esc(t.description)}</p>` : ""}
    <div class="task-meta">${meta}</div>
    <div class="status-row">${STATUSES.filter(([k]) => k !== t.status).map(([k, l]) =>
      `<button class="small" data-action="status" data-id="${t.id}" data-status="${k}">${l}</button>`).join("")}</div>
  </div>`;
}

function taskForm() {
  return formHtml("addTask", `
    <input name="title" placeholder="What needs doing?" required>
    <textarea name="description" rows="2" placeholder="Details (optional)"></textarea>
    <div class="row">
      <label>For <select name="assignee_id">${userOptions(members(), me.id)}</select></label>
      <label>Due <input type="date" name="due_date"></label>
      <label>Priority <select name="priority">${prioOptions()}</select></label>
    </div>
    <div><button class="primary">Add task</button></div>`);
}

async function viewTasks(params) {
  const who = Number(params.get("user")) || null;
  const showDone = params.get("done") === "1";
  let query = sb.from("tasks").select("*");
  if (who) query = query.eq("assignee_id", who);
  if (!showDone) {
    const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
    query = query.or(`status.neq.done,updated_at.gte.${weekAgo}`);
  }
  const rows = sortTasks(await q(query));
  const cols = STATUSES.map(([key, label]) => {
    const list = rows.filter((t) => t.status === key);
    return `<section class="column"><h2>${label} <span class="count">${list.length}</span></h2>
      ${list.map((t) => taskCard(t)).join("") || `<p class="muted empty">Empty</p>`}</section>`;
  }).join("");
  const empty = !rows.some((t) => t.status !== "done");
  return `
  <div class="page-head"><h1>Tasks</h1>
    ${formHtml("filterTasks", `
      <select name="user" data-autosubmit>${userOptions(members(), who, "Everyone")}</select>
      <label class="inline"><input type="checkbox" name="done" value="1" ${showDone ? "checked" : ""} data-autosubmit> Show all done</label>`, "row")}
  </div>
  <details class="card add" ${empty ? "open" : ""}><summary>+ New task</summary>${taskForm()}</details>
  <div class="board">${cols}</div>
  ${showDone ? "" : `<p class="muted">The Done column shows tasks finished in the last 7 days.</p>`}`;
}

async function viewTaskEdit(params) {
  const t = (await q(sb.from("tasks").select("*").eq("id", Number(params.get("id")) || 0)))[0];
  if (!t) return `<div class="card"><p>That task no longer exists.</p><a class="btn" href="#/tasks">Back to tasks</a></div>`;
  return `<div class="card"><h1>Edit task</h1>
    ${formHtml("editTask", `<input type="hidden" name="id" value="${t.id}">
      <label>Title <input name="title" value="${esc(t.title)}" required></label>
      <label>Details <textarea name="description" rows="4">${esc(t.description)}</textarea></label>
      <div class="row">
        <label>Assign to <select name="assignee_id">${userOptions(members(), t.assignee_id, "Unassigned")}</select></label>
        <label>Due <input type="date" name="due_date" value="${esc(t.due_date || "")}"></label>
      </div>
      <div class="row">
        <label>Priority <select name="priority">${prioOptions(t.priority)}</select></label>
        <label>Status <select name="status">${STATUSES.map(([k, l]) => `<option value="${k}" ${k === t.status ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      </div>
      <p class="muted">From ${esc(nameOf(t.created_by))} · created ${new Date(t.created_at).toLocaleString()} · updated ${new Date(t.updated_at).toLocaleString()}</p>
      <div class="row">
        <button class="primary">Save</button>
        <a class="btn" href="#/tasks">Cancel</a>
        <button type="button" class="danger right" data-action="deleteTask" data-id="${t.id}">Delete</button>
      </div>`)}</div>`;
}

// ------------------------------------------------------------------ Work log history
async function viewHistory(params) {
  const end = validDay(params.get("to")) || today();
  const start = validDay(params.get("from")) || addDays(end, -13);
  const who = Number(params.get("user")) || null;
  let query = sb.from("logs").select("*").gte("day", start).lte("day", end)
    .order("day", { ascending: false }).order("created_at");
  if (who) query = query.eq("member_id", who);
  const rows = await q(query);
  const byDay = {};
  for (const l of rows) (byDay[l.day] ||= []).push(l);
  const days = Object.entries(byDay).map(([day, list]) => `
    <section class="card"><h2><a href="#/today?d=${day}">${prettyDay(day)}</a></h2>
      ${list.sort((a, b) => nameOf(a.member_id).localeCompare(nameOf(b.member_id))).map((l) => `
        <div class="log"><div class="log-who">${esc(nameOf(l.member_id))}</div><div class="log-text">${esc(l.content)}</div></div>`).join("")}
    </section>`).join("");
  return `
  <div class="page-head"><h1>Work log history</h1>
    ${formHtml("filterHistory", `
      <select name="user">${userOptions(members(), who, "Everyone")}</select>
      <label class="inline">From <input type="date" name="from" value="${start}"></label>
      <label class="inline">To <input type="date" name="to" value="${end}"></label>
      <button>Show</button>`, "row")}
  </div>
  ${days || `<p class="muted">No work log entries in this range.</p>`}`;
}

// ------------------------------------------------------------------ Routine
async function viewRoutine() {
  const rows = sortRoutines(await q(sb.from("routines").select("*"))).sort((a, b) => b.active - a.active);
  const body = rows.map((r) => `<tr class="${r.active ? "" : "inactive"}">
      <td>${esc(r.time_of_day || "-")}</td>
      <td>${esc(r.title)}${r.active ? "" : ` <span class="tag">paused</span>`}</td>
      <td>${r.member_id ? esc(nameOf(r.member_id)) : "Everyone"}</td>
      <td>${r.weekdays_only ? "Mon–Fri" : "Every day"}</td>
      <td class="actions">
        <button class="small" data-action="routineActive" data-id="${r.id}" data-active="${r.active ? "" : 1}">${r.active ? "Pause" : "Resume"}</button>
        <button class="small danger" data-action="routineDelete" data-id="${r.id}">Delete</button></td>
    </tr>`).join("") || `<tr><td colspan="5" class="muted">No routine items yet.</td></tr>`;
  return `<h1>Daily routine</h1>
    <p class="muted">These items appear on each person's Today page as a checklist. Items for "Everyone" show for the whole team.</p>
    <section class="card"><h2>Add routine item</h2>
    ${formHtml("addRoutine", `
      <div class="row">
        <label class="grow">Item <input name="title" required placeholder="e.g. Morning stand-up"></label>
        <label>Time <input type="time" name="time_of_day"></label>
        <label>For <select name="member_id">${userOptions(members(), null, "Everyone")}</select></label>
      </div>
      <label class="inline"><input type="checkbox" name="weekdays_only" value="1" checked> Weekdays only (Mon–Fri)</label>
      <div><button class="primary">Add</button></div>`)}</section>
    <section class="card"><table class="table">
      <thead><tr><th>Time</th><th>Item</th><th>For</th><th>Days</th><th></th></tr></thead>
      <tbody>${body}</tbody></table></section>`;
}

// ------------------------------------------------------------------ Team
async function viewTeam() {
  const hidden = everyone.filter((p) => !p.active);
  return `<h1>Team members</h1>
    <p class="muted">Share this page's link with your team. Each person picks their name the first time they open it.</p>
    <section class="card"><h2>Add a member</h2>
      ${formHtml("addMember", `<input name="name" required placeholder="Name">
        <div><button class="primary">Add</button></div>`, "row")}</section>
    <section class="card"><table class="table">
      <thead><tr><th>Name</th><th></th></tr></thead>
      <tbody>${members().map((u) => `<tr>
        <td>${esc(u.name)}${u.id === me.id ? " (you)" : ""}</td>
        <td class="actions">
          <button class="small" data-action="renameMember" data-id="${u.id}">Rename</button>
          ${u.id === me.id ? "" : `<button class="small danger" data-action="hideMember" data-id="${u.id}">Remove</button>`}
        </td></tr>`).join("")}</tbody></table></section>
    ${hidden.length ? `<section class="card"><h2>Removed</h2><table class="table"><tbody>${hidden.map((u) => `<tr>
      <td class="muted">${esc(u.name)}</td>
      <td class="actions"><button class="small" data-action="restoreMember" data-id="${u.id}">Restore</button></td></tr>`).join("")}
      </tbody></table></section>` : ""}`;
}

// ------------------------------------------------------------------ form submits
const forms = {
  async join(v) {
    const name = v.name.trim();
    const existing = members().find((m) => m.name.toLowerCase() === name.toLowerCase());
    const row = existing || (await q(sb.from("members").insert({ name }).select().single()));
    localStorage.setItem(ME_KEY, row.id);
    flash(`Welcome, ${row.name}!`);
  },
  async addMember(v) {
    await q(sb.from("members").insert({ name: v.name.trim() }));
    flash("Member added.");
  },
  async addTask(v) {
    await q(sb.from("tasks").insert({
      title: v.title.trim(), description: (v.description || "").trim(),
      assignee_id: Number(v.assignee_id) || me.id, created_by: me.id,
      due_date: v.due_date || null, priority: v.priority || "normal",
    }));
    flash("Task added.");
  },
  async editTask(v) {
    await q(sb.from("tasks").update({
      title: v.title.trim(), description: (v.description || "").trim(),
      assignee_id: Number(v.assignee_id) || null, due_date: v.due_date || null,
      priority: v.priority, status: v.status,
    }).eq("id", Number(v.id)));
    flash("Task updated.");
    go("#/tasks");
  },
  async addLog(v) {
    await q(sb.from("logs").insert({ member_id: me.id, day: v.day, content: v.content.trim() }));
    flash("Work log saved.");
  },
  async addRoutine(v) {
    await q(sb.from("routines").insert({
      title: v.title.trim(), time_of_day: v.time_of_day || "",
      member_id: Number(v.member_id) || null, weekdays_only: Boolean(v.weekdays_only),
    }));
    flash("Routine item added.");
  },
  filterTasks(v) {
    const p = new URLSearchParams();
    if (v.user) p.set("user", v.user);
    if (v.done) p.set("done", "1");
    go(`#/tasks${[...p].length ? "?" + p : ""}`);
    return "navigated";
  },
  filterHistory(v) {
    go(`#/history?${new URLSearchParams({ user: v.user, from: v.from, to: v.to })}`);
    return "navigated";
  },
};

app.addEventListener("submit", async (e) => {
  const form = e.target.closest("form[data-form]");
  if (!form) return;
  e.preventDefault();
  const values = Object.fromEntries(new FormData(form));
  form.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    if ((await forms[form.dataset.form](values)) === "navigated") return;
  } catch (err) {
    flash(err.message, "error");
  }
  render();
});

app.addEventListener("change", (e) => {
  if (e.target.matches("[data-autosubmit]")) e.target.form.requestSubmit();
});

// ------------------------------------------------------------------ button actions
const actions = {
  refresh() {},
  pickMe(d) { localStorage.setItem(ME_KEY, d.id); },
  switchUser() { localStorage.removeItem(ME_KEY); },
  async check(d) {
    const key = { routine_id: Number(d.id), member_id: me.id, day: d.day };
    if (d.on) await q(sb.from("routine_checks").delete().match(key));
    else await q(sb.from("routine_checks").insert(key));
  },
  async status(d) {
    await q(sb.from("tasks").update({ status: d.status }).eq("id", Number(d.id)));
  },
  async deleteTask(d) {
    if (!confirm("Delete this task?")) return "cancel";
    await q(sb.from("tasks").delete().eq("id", Number(d.id)));
    flash("Task deleted.");
    go("#/tasks");
  },
  async deleteLog(d) {
    if (!confirm("Delete this work log entry?")) return "cancel";
    await q(sb.from("logs").delete().eq("id", Number(d.id)));
  },
  async routineActive(d) {
    await q(sb.from("routines").update({ active: Boolean(d.active) }).eq("id", Number(d.id)));
  },
  async routineDelete(d) {
    if (!confirm("Delete this routine item and its history?")) return "cancel";
    await q(sb.from("routines").delete().eq("id", Number(d.id)));
  },
  async renameMember(d) {
    const name = prompt("New name:", nameOf(Number(d.id)));
    if (!name || !name.trim()) return "cancel";
    await q(sb.from("members").update({ name: name.trim() }).eq("id", Number(d.id)));
  },
  async hideMember(d) {
    if (!confirm(`Remove ${nameOf(Number(d.id))} from the team? Their past tasks and logs are kept.`)) return "cancel";
    await q(sb.from("members").update({ active: false }).eq("id", Number(d.id)));
  },
  async restoreMember(d) {
    await q(sb.from("members").update({ active: true }).eq("id", Number(d.id)));
  },
};

app.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  e.preventDefault();
  el.disabled = true;
  try {
    if ((await actions[el.dataset.action]({ ...el.dataset })) === "cancel") { el.disabled = false; return; }
  } catch (err) {
    flash(err.message, "error");
  }
  render();
});

// ------------------------------------------------------------------ live updates
let refreshTimer = null;

function isEditing() {
  return [...app.querySelectorAll("input, textarea")].some((el) =>
    el.type !== "hidden" && el.type !== "checkbox" && el.value !== el.defaultValue);
}

function onRemoteChange() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (isEditing()) document.getElementById("update-pill")?.removeAttribute("hidden");
    else render();
  }, 600);
}

// ------------------------------------------------------------------ start
window.addEventListener("hashchange", render);
if (configured) {
  sb.channel("team-daily").on("postgres_changes", { event: "*", schema: "public" }, onRemoteChange).subscribe();
}
render();
