// Task follow-up (Ажлын лист) — the Excel follow-up sheet as a shared web page.
// Same Supabase project as Team Daily; tables come from followup-schema.sql.
// Anyone with the link can view and edit; changes appear live for everyone.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const app = document.getElementById("app");
const meInput = document.getElementById("me");
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });

const STATUSES = [["ongoing", "Ongoing"], ["done", "Done"], ["not_started", "Not started"], ["blocked", "Blocked"]];
const NAME_KEY = "followup.name";

let tasks = [];
let notes = [];
let memberNames = [];
let editingId = null;          // task being edited (row turns into a form)
let adding = false;            // "new task" row is open
const expanded = new Set();    // tasks showing their full note history
const filters = { q: "", person: "", status: "", hideDone: false };

// ------------------------------------------------------------------ helpers
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const localISO = (d = new Date()) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const today = () => localISO();
const shortDay = (iso) => iso
  ? new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }).replace(" ", "-")
  : "";
const noteDay = (ts) => { const d = new Date(ts); return `${d.getMonth() + 1}/${d.getDate()}`; };
const splitPeople = (s) => String(s || "").split(/[,;]/).map((x) => x.trim()).filter(Boolean);
const myName = () => meInput.value.trim();
const isLate = (t) => t.status !== "done" && t.due_date && t.due_date < today();

async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

let toastTimer;
function toast(text, err = false) {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = "toast" + (err ? " err" : "");
  el.textContent = text;
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), err ? 6000 : 2000);
}
async function safely(fn) {
  try { await fn(); } catch (e) { console.error(e); toast("Алдаа: " + (e.message || e), true); }
}

// ------------------------------------------------------------------ data
async function load() {
  [tasks, notes] = await Promise.all([
    q(sb.from("followup_tasks").select("*").order("sort_no").order("id")),
    q(sb.from("followup_notes").select("*").order("created_at").order("id")),
  ]);
}

async function loadMembers() {
  try {
    const rows = await q(sb.from("members").select("id,name,active").order("name"));
    memberNames = rows.filter((r) => r.active).map((r) => r.name);
    if (!localStorage.getItem(NAME_KEY)) {
      const mine = rows.find((r) => r.id === Number(localStorage.getItem("teamDaily.memberId")));
      if (mine) meInput.value = mine.name;
    }
  } catch { /* the Team Daily members table is optional here */ }
}

// ------------------------------------------------------------------ view
function shell() {
  app.innerHTML = `
  <div class="fu-head">
    <h1>Ажлын лист</h1>
    <div class="chips" id="chips"></div>
  </div>
  <div class="filters">
    <input type="search" id="f-q" placeholder="Хайх…">
    <select id="f-person"></select>
    <select id="f-status"><option value="">Бүх статус</option>
      ${STATUSES.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>
    <label class="inline"><input type="checkbox" id="f-done"> Done-г нуух</label>
    <span style="flex:1"></span>
    <button class="fu-btn" data-act="csv">Excel (CSV) татах</button>
    <button class="fu-btn primary" data-act="add">+ Шинэ ажил</button>
  </div>
  <div class="table-wrap"><table class="fu">
    <thead><tr>
      <th>№</th><th>Ажлын лист</th><th>Хариуцагч</th><th>Эхэлсэн огноо</th>
      <th>Төлөвлөсөн дуусах хугацаа</th><th>Статус</th><th>Тайлбар / Явц</th><th></th>
    </tr></thead>
    <tbody id="rows"></tbody>
  </table></div>`;
}

function people() {
  const all = new Set(memberNames);
  tasks.forEach((t) => splitPeople(t.owners).forEach((p) => all.add(p)));
  return [...all].sort((a, b) => a.localeCompare(b));
}

function visibleTasks() {
  const text = filters.q.toLowerCase();
  return tasks.filter((t) =>
    (!filters.hideDone || t.status !== "done") &&
    (!filters.status || t.status === filters.status) &&
    (!filters.person || splitPeople(t.owners).some((p) => p === filters.person || p === "Бүгд")) &&
    (!text || [t.title, t.owners, ...notesOf(t.id).map((n) => n.content)].join(" ").toLowerCase().includes(text)));
}
const notesOf = (id) => notes.filter((n) => n.task_id === id);

function renderChips() {
  const count = (fn) => tasks.filter(fn).length;
  document.getElementById("chips").innerHTML = `
    <span class="chip">Нийт<b>${tasks.length}</b></span>
    <span class="chip">Ongoing<b>${count((t) => t.status === "ongoing")}</b></span>
    <span class="chip ok">Done<b>${count((t) => t.status === "done")}</b></span>
    <span class="chip bad">Хугацаа хэтэрсэн<b>${count(isLate)}</b></span>`;

  const sel = document.getElementById("f-person");
  sel.innerHTML = `<option value="">Бүх хүн</option>` +
    people().map((p) => `<option ${p === filters.person ? "selected" : ""}>${esc(p)}</option>`).join("");
  document.getElementById("people").innerHTML = people().map((p) => `<option value="${esc(p)}">`).join("");
}

const statusSelect = (t) => `<select data-act="status" data-id="${t.id}" aria-label="Статус">
  ${STATUSES.map(([k, l]) => `<option value="${k}" ${k === t.status ? "selected" : ""}>${l}</option>`).join("")}</select>`;

function notesCell(t) {
  const list = notesOf(t.id);
  const shown = expanded.has(t.id) ? list : list.slice(-2);
  const hidden = list.length - shown.length;
  return `
    ${hidden > 0 ? `<button class="more" data-act="expand" data-id="${t.id}">Өмнөх ${hidden} бичлэг харах</button>` : ""}
    ${shown.map((n) => `<div class="note">
        <span class="meta">${noteDay(n.created_at)}${n.author ? " " + esc(n.author) : ""}:</span>
        <span>${esc(n.content)}</span>
        <button class="icon-btn del" data-act="del-note" data-id="${n.id}" title="Устгах">×</button>
      </div>`).join("")}
    ${expanded.has(t.id) && list.length > 2 ? `<button class="more" data-act="expand" data-id="${t.id}">Хураах</button>` : ""}
    <form class="note-form" data-form="note" data-id="${t.id}">
      <input name="content" placeholder="Явц бичих… (Enter)" autocomplete="off">
    </form>`;
}

function viewRow(t, i) {
  return `<tr class="${t.status === "done" ? "done" : ""}">
    <td class="c">${i + 1}</td>
    <td class="title">${esc(t.title)}</td>
    <td class="owners">${splitPeople(t.owners).map((p) => `<span class="person">${esc(p)}</span>`).join("")}</td>
    <td class="date">${shortDay(t.start_date)}</td>
    <td class="date ${isLate(t) ? "late" : ""}" ${isLate(t) ? `title="Хугацаа хэтэрсэн"` : ""}>${shortDay(t.due_date)}</td>
    <td class="st ${t.status}">${statusSelect(t)}</td>
    <td class="notes">${notesCell(t)}</td>
    <td class="acts"><button class="icon-btn" data-act="edit" data-id="${t.id}" title="Засах">✎</button></td>
  </tr>`;
}

function formRow(t, i) {
  const isNew = !t;
  t = t || { sort_no: (tasks.at(-1)?.sort_no ?? 0) + 1, title: "", owners: myName(), start_date: today(), due_date: today(), status: "ongoing" };
  return `<tr class="editing ${isNew ? "add-row" : ""}"><td colspan="8">
    <form data-form="${isNew ? "create" : "save"}" data-id="${t.id ?? ""}" class="filters" style="margin:0">
      <label style="width:4.5rem">№ <input name="sort_no" type="number" value="${t.sort_no}"></label>
      <label style="flex:1;min-width:20rem">Ажлын лист <textarea name="title" rows="2" required>${esc(t.title)}</textarea></label>
      <label style="width:12rem">Хариуцагч <input name="owners" list="people" value="${esc(t.owners)}" placeholder="Нэр, Нэр"></label>
      <label>Эхэлсэн <input name="start_date" type="date" value="${t.start_date || ""}"></label>
      <label>Дуусах <input name="due_date" type="date" value="${t.due_date || ""}"></label>
      <label>Статус <select name="status">${STATUSES.map(([k, l]) => `<option value="${k}" ${k === t.status ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <button class="fu-btn primary" type="submit">Хадгалах</button>
      <button class="fu-btn" type="button" data-act="cancel">Болих</button>
      ${isNew ? "" : `<button class="fu-btn danger" type="button" data-act="delete" data-id="${t.id}">Устгах</button>`}
    </form></td></tr>`;
}

let pending = false;
function renderTable(force = false) {
  // Don't wipe what someone is typing in the table when a teammate's change arrives.
  if (!force && document.activeElement?.closest("#rows")) { pending = true; return; }
  pending = false;
  renderChips();
  const rows = visibleTasks();
  document.getElementById("rows").innerHTML =
    (adding ? formRow(null) : "") +
    (rows.length ? rows.map((t, i) => (t.id === editingId ? formRow(t, i) : viewRow(t, i))).join("")
      : `<tr><td colspan="8" class="empty">Ажил олдсонгүй.</td></tr>`);
}
app.addEventListener("focusout", () => setTimeout(() => {
  if (pending && !document.activeElement?.closest("#rows")) renderTable();
}));

async function refresh() { await safely(async () => { await load(); renderTable(); }); }

// ------------------------------------------------------------------ actions
function needName() {
  if (myName()) return false;
  toast("Дээд хэсэгт нэрээ бичнэ үү", true);
  meInput.focus();
  return true;
}

function taskValues(form) {
  const v = Object.fromEntries(new FormData(form));
  return {
    sort_no: Number(v.sort_no) || 0, title: v.title.trim(), owners: v.owners.trim(),
    start_date: v.start_date || null, due_date: v.due_date || null, status: v.status,
  };
}

const forms = {
  async note(form) {
    if (needName()) return;
    const content = form.content.value.trim();
    if (!content) return;
    const row = await q(sb.from("followup_notes")
      .insert({ task_id: Number(form.dataset.id), author: myName(), content }).select().single());
    notes.push(row);
    form.content.value = "";
    renderTable(true);
    document.querySelector(`form[data-form=note][data-id="${form.dataset.id}"] input`)?.focus();
  },
  async create(form) {
    const row = await q(sb.from("followup_tasks").insert(taskValues(form)).select().single());
    tasks.push(row);
    adding = false;
    await refresh();
    toast("Нэмэгдлээ");
  },
  async save(form) {
    await q(sb.from("followup_tasks").update(taskValues(form)).eq("id", Number(form.dataset.id)));
    editingId = null;
    await refresh();
    toast("Хадгаллаа");
  },
};

const clicks = {
  add() { adding = true; editingId = null; renderTable(true); document.querySelector("#rows textarea")?.focus(); },
  edit(id) { editingId = id; adding = false; renderTable(true); },
  cancel() { editingId = null; adding = false; renderTable(true); },
  expand(id) { expanded.has(id) ? expanded.delete(id) : expanded.add(id); renderTable(true); },
  async delete(id) {
    const t = tasks.find((x) => x.id === id);
    if (!confirm(`Энэ ажлыг устгах уу?\n\n${t?.title ?? ""}`)) return;
    await q(sb.from("followup_tasks").delete().eq("id", id));
    editingId = null;
    await refresh();
  },
  async "del-note"(id) {
    if (!confirm("Энэ бичлэгийг устгах уу?")) return;
    await q(sb.from("followup_notes").delete().eq("id", id));
    notes = notes.filter((n) => n.id !== id);
    renderTable(true);
  },
  csv() {
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["№", "Ажлын лист", "Хариуцагч", "Эхэлсэн огноо", "Төлөвлөсөн дуусах хугацаа", "Статус", "Тайлбар"]]
      .concat(visibleTasks().map((t, i) => [i + 1, t.title, t.owners, t.start_date, t.due_date,
        STATUSES.find(([k]) => k === t.status)?.[1],
        notesOf(t.id).map((n) => `${noteDay(n.created_at)}${n.author ? " " + n.author : ""}: ${n.content}`).join("\n")]))
      .map((r) => r.map(cell).join(","));
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = Object.assign(document.createElement("a"),
      { href: URL.createObjectURL(blob), download: `task-followup-${today()}.csv` });
    a.click();
    URL.revokeObjectURL(a.href);
  },
};

app.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-act]");
  if (!btn || btn.tagName === "SELECT" || !clicks[btn.dataset.act]) return;
  e.preventDefault();
  safely(() => clicks[btn.dataset.act](Number(btn.dataset.id)));
});

app.addEventListener("submit", (e) => {
  const form = e.target.closest("form[data-form]");
  if (!form) return;
  e.preventDefault();
  const button = form.querySelector("button[type=submit]");
  if (button) button.disabled = true;
  safely(() => forms[form.dataset.form](form)).finally(() => { if (button) button.disabled = false; });
});

app.addEventListener("change", (e) => {
  const el = e.target;
  if (el.dataset.act === "status") {
    const id = Number(el.dataset.id);
    safely(async () => {
      await q(sb.from("followup_tasks").update({ status: el.value }).eq("id", id));
      tasks.find((t) => t.id === id).status = el.value;
      el.blur();
      renderTable(true);
    });
  } else if (el.id === "f-person") { filters.person = el.value; renderTable(true); }
  else if (el.id === "f-status") { filters.status = el.value; renderTable(true); }
  else if (el.id === "f-done") { filters.hideDone = el.checked; renderTable(true); }
});
app.addEventListener("input", (e) => {
  if (e.target.id === "f-q") { filters.q = e.target.value; renderTable(true); }
});

meInput.value = localStorage.getItem(NAME_KEY) || "";
meInput.addEventListener("change", () => localStorage.setItem(NAME_KEY, myName()));

// ------------------------------------------------------------------ start
(async () => {
  try {
    await Promise.all([load(), loadMembers()]);
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="card"><h2>Мэдээллийн сантай холбогдож чадсангүй</h2>
      <p>Supabase дээр <code>followup-schema.sql</code> файлыг ажиллуулсан эсэхээ шалгана уу (README-г үзнэ үү).</p>
      <p class="muted">${esc(e.message || e)}</p></div>`;
    return;
  }
  shell();
  renderTable(true);
  let timer;
  const soon = () => { clearTimeout(timer); timer = setTimeout(refresh, 300); };
  sb.channel("followup")
    .on("postgres_changes", { event: "*", schema: "public", table: "followup_tasks" }, soon)
    .on("postgres_changes", { event: "*", schema: "public", table: "followup_notes" }, soon)
    .subscribe();
})();
