"use strict";

const STORAGE_KEY = "app-das-aulas-pwa-v1";
const emptyState = () => ({ classes: [], students: [], subjects: [], attendance: [], grades: [], lessons: [] });
let state = loadState();
let currentView = "home";
let selectedClassId = "";
let calendarCursor = startOfMonth(new Date());
let selectedCalendarDate = toISODate(new Date());
let attendanceDraft = {};
const filters = {
  classes: "", subjects: "", gradesClass: "", gradesSearch: "",
  lessonsSubject: "", lessonsClass: "", lessonsStatus: "", lessonsPeriod: "all", lessonsSearch: "",
  calendarSubject: "", attendanceHistoryClass: ""
};

const viewEl = document.querySelector("#view");
const modalRoot = document.querySelector("#modalRoot");
const toastEl = document.querySelector("#toast");
const backupFileEl = document.querySelector("#backupFile");

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    return normalizeState(JSON.parse(raw));
  } catch { return emptyState(); }
}
function normalizeState(data) {
  const base = emptyState();
  if (!data || typeof data !== "object") return base;
  for (const key of Object.keys(base)) base[key] = Array.isArray(data[key]) ? data[key].filter(item => item && typeof item === 'object') : [];
  return base;
}
function saveState(message) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (message) toast(message);
}
function uid() {
  return globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}
function byId(list, id) { return list.find(item => item.id === id); }
function className(id) { return byId(state.classes, id)?.name || "Turma removida"; }
function subjectName(id) { return byId(state.subjects, id)?.name || "Sem disciplina"; }
function studentName(id) { return byId(state.students, id)?.name || "Aluno removido"; }
function studentsOf(classId) { return state.students.filter(s => s.classId === classId).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR")); }
function toISODate(date) {
  const y = date.getFullYear(), m = String(date.getMonth()+1).padStart(2,"0"), d = String(date.getDate()).padStart(2,"0");
  return `${y}-${m}-${d}`;
}
function parseISODate(value) {
  const [y,m,d] = String(value || "").split("-").map(Number);
  return y && m && d ? new Date(y, m-1, d) : new Date();
}
function formatDate(value) {
  if (!value) return "Sem data";
  return parseISODate(value).toLocaleDateString("pt-BR", { day:"2-digit", month:"short", year:"numeric" });
}
function startOfMonth(date) { return new Date(date.getFullYear(), date.getMonth(), 1); }
function addMonths(date, amount) { return new Date(date.getFullYear(), date.getMonth()+amount, 1); }
function statusLabel(status) { return ({ planned:"Planejada", taught:"Ministrada", cancelled:"Cancelada" })[status] || status; }
function statusClass(status) { return status === "taught" ? "green" : status === "cancelled" ? "red" : "amber"; }
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toastEl.classList.remove("show"), 2600);
}
function options(list, selected, placeholder) {
  return `<option value="">${esc(placeholder)}</option>` + list.map(item =>
    `<option value="${esc(item.id)}" ${item.id===selected?"selected":""}>${esc(item.name)}</option>`).join("");
}
function emptyBox(title, text, actionHtml="") {
  return `<div class="card empty"><strong>${esc(title)}</strong><span>${esc(text)}</span>${actionHtml?`<div class="actions" style="justify-content:center">${actionHtml}</div>`:""}</div>`;
}
function sectionHead(title, subtitle, actionHtml="") {
  return `<div class="section-head"><div><h2>${esc(title)}</h2>${subtitle?`<p>${esc(subtitle)}</p>`:""}</div>${actionHtml}</div>`;
}
function openModal(title, bodyHtml) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-backdrop>
    <section class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" type="button" data-close aria-label="Fechar">×</button></div>
      ${bodyHtml}
    </section></div>`;
  modalRoot.querySelector("[data-close]").addEventListener("click", closeModal);
  modalRoot.querySelector("[data-close-backdrop]").addEventListener("click", event => {
    if (event.target === event.currentTarget) closeModal();
  });
  modalRoot.querySelector("input,select,textarea,button:not([data-close])")?.focus();
}
function closeModal() { modalRoot.innerHTML = ""; }
function confirmDelete(title, text, onConfirm) {
  openModal(title, `<p class="meta">${esc(text)}</p>
    <div class="actions"><button class="btn danger" id="confirmDeleteBtn" type="button">Excluir</button>
    <button class="btn ghost" type="button" data-cancel>Cancelar</button></div>`);
  modalRoot.querySelector("[data-cancel]").addEventListener("click", closeModal);
  modalRoot.querySelector("#confirmDeleteBtn").addEventListener("click", () => { closeModal(); onConfirm(); });
}
function formData(form) { return Object.fromEntries(new FormData(form).entries()); }
function setView(view) {
  currentView = view;
  document.querySelectorAll("[data-nav]").forEach(btn => btn.classList.toggle("active", btn.dataset.nav === view));
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function render() {
  const views = { home: renderHome, classes: renderClasses, subjects: renderSubjects, attendance: renderAttendance, grades: renderGrades, lessons: renderLessons, calendar: renderCalendar };
  (views[currentView] || renderHome)();
}

function renderHome() {
  const today = toISODate(new Date());
  const upcoming = state.lessons.filter(l => l.date >= today && l.status === "planned")
    .sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,4);
  const recent = state.lessons.filter(l => l.status === "taught")
    .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,4);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  viewEl.innerHTML = `
    <section class="hero"><h2>Suas aulas, organizadas no bolso.</h2>
      <p>Turmas, chamada, notas, conteúdos e calendário — inclusive sem internet depois do primeiro acesso.</p></section>
    ${standalone ? "" : `<div class="notice"><strong>Para instalar no iPhone:</strong> abra este endereço no Safari, toque em <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.</div>`}
    <div class="quick-actions">
      <button data-go="attendance" type="button">Fazer chamada</button>
      <button data-go="lessons" type="button">Planejar aula</button>
      <button data-go="grades" type="button">Lançar nota</button>
      <button data-go="calendar" type="button">Ver calendário</button>
    </div>
    <section class="grid stats">
      <div class="card stat"><strong>${state.classes.length}</strong><span>Turmas</span></div>
      <div class="card stat"><strong>${state.students.length}</strong><span>Alunos</span></div>
      <div class="card stat"><strong>${state.subjects.length}</strong><span>Disciplinas</span></div>
      <div class="card stat"><strong>${state.lessons.length}</strong><span>Aulas registradas</span></div>
    </section>
    ${sectionHead("Próximas aulas", "Planejamentos a partir de hoje")}
    ${upcoming.length ? `<div class="list">${upcoming.map(lessonCard).join("")}</div>` :
      emptyBox("Nenhuma aula planejada", "Crie um planejamento para ele aparecer aqui.", `<button class="btn" data-new-lesson type="button">Planejar aula</button>`)}
    ${sectionHead("Últimos conteúdos ministrados", "")}
    ${recent.length ? `<div class="list">${recent.map(lessonCard).join("")}</div>` :
      emptyBox("Nada ministrado ainda", "Quando marcar uma aula como ministrada, ela aparece aqui.")}
    ${sectionHead("Backup dos dados", "Sem sincronização em nuvem nesta versão")}
    <div class="card">
      <p class="meta">Os dados ficam <strong>neste aparelho</strong>, no armazenamento do navegador/app instalado. Exporte um backup JSON com frequência e guarde em local seguro.</p>
      <div class="actions">
        <button class="btn secondary" id="exportBackup" type="button">Exportar backup</button>
        <button class="btn ghost" id="importBackup" type="button">Importar backup</button>
      </div>
    </div>`;
  bindCommon();
  document.querySelector("#exportBackup").addEventListener("click", exportBackup);
  document.querySelector("#importBackup").addEventListener("click", () => backupFileEl.click());
}

function lessonCard(lesson) {
  const subject = byId(state.subjects, lesson.subjectId);
  return `<article class="card">
    <div class="card-title"><div><h3>${esc(lesson.title || "Aula sem título")}</h3>
      <div class="meta">${formatDate(lesson.date)}${lesson.time?` · ${esc(lesson.time)}`:""} · ${esc(className(lesson.classId))}</div></div>
      <span class="pill ${statusClass(lesson.status)}">${esc(statusLabel(lesson.status))}</span></div>
    <div class="actions"><span class="pill"><i class="dot" style="background:${esc(subject?.color || "#94a3b8")}"></i>${esc(subjectName(lesson.subjectId))}</span></div>
    ${lesson.content?`<p class="meta"><strong>Conteúdo:</strong> ${esc(lesson.content)}</p>`:""}
    <div class="actions"><button class="btn small secondary" data-edit-lesson="${esc(lesson.id)}" type="button">Editar</button>
    <button class="btn small danger" data-delete-lesson="${esc(lesson.id)}" type="button">Excluir</button></div>
  </article>`;
}

function renderClasses() {
  const term = filters.classes.toLowerCase();
  const classes = state.classes.filter(c => [c.name,c.shift,c.room,subjectName(c.subjectId)].join(" ").toLowerCase().includes(term))
    .sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
  viewEl.innerHTML = `
    ${sectionHead("Turmas", "Cadastre turmas e seus alunos", `<button class="btn" id="newClass" type="button">Nova turma</button>`)}
    <div class="toolbar"><label>Buscar<input id="classSearch" value="${esc(filters.classes)}" placeholder="Nome, turno, sala ou disciplina"></label></div>
    ${classes.length ? `<div class="grid cards">${classes.map(c => {
      const subject = byId(state.subjects,c.subjectId);
      return `<article class="card"><div class="card-title"><div><h3>${esc(c.name)}</h3>
        <div class="meta">${esc([c.shift,c.room].filter(Boolean).join(" · ") || "Sem turno/sala")}</div></div>
        <span class="pill"><i class="dot" style="background:${esc(subject?.color || "#94a3b8")}"></i>${esc(subjectName(c.subjectId))}</span></div>
        <p class="meta"><strong>${studentsOf(c.id).length}</strong> aluno(s)</p>
        ${c.notes?`<p class="meta">${esc(c.notes)}</p>`:""}
        <div class="actions">
          <button class="btn small" data-open-class="${esc(c.id)}" type="button">Alunos</button>
          <button class="btn small secondary" data-edit-class="${esc(c.id)}" type="button">Editar</button>
          <button class="btn small danger" data-delete-class="${esc(c.id)}" type="button">Excluir</button>
        </div></article>`;
    }).join("")}</div>` : emptyBox("Nenhuma turma encontrada", "Cadastre a primeira turma para começar.", `<button class="btn" id="newClassEmpty" type="button">Nova turma</button>`)}
    <div id="classDetail"></div>`;
  document.querySelector("#newClass").addEventListener("click", () => classForm());
  document.querySelector("#newClassEmpty")?.addEventListener("click", () => classForm());
  document.querySelector("#classSearch").addEventListener("input", e => { filters.classes = e.target.value; renderClasses(); refocus("#classSearch"); });
  viewEl.querySelectorAll("[data-edit-class]").forEach(b=>b.addEventListener("click",()=>classForm(byId(state.classes,b.dataset.editClass))));
  viewEl.querySelectorAll("[data-delete-class]").forEach(b=>b.addEventListener("click",()=>deleteClass(b.dataset.deleteClass)));
  viewEl.querySelectorAll("[data-open-class]").forEach(b=>b.addEventListener("click",()=>{ selectedClassId=b.dataset.openClass; renderClassDetail(true); }));
  if (selectedClassId && byId(state.classes, selectedClassId)) renderClassDetail();
}
function refocus(selector) {
  const el = document.querySelector(selector);
  if (el) { el.focus(); el.setSelectionRange?.(el.value.length, el.value.length); }
}
function renderClassDetail(scroll=false) {
  const cls = byId(state.classes, selectedClassId);
  const target = document.querySelector("#classDetail");
  if (!cls || !target) return;
  const students = studentsOf(cls.id);
  target.innerHTML = `
    ${sectionHead(`Alunos · ${cls.name}`, `${students.length} aluno(s) cadastrado(s)`,
      `<span class="actions" style="margin:0"><button class="btn small" id="newStudent" type="button">Novo aluno</button>
       <button class="btn small secondary" id="importStudents" type="button">Importar lista</button></span>`)}
    ${students.length ? `<div class="list">${students.map((s,i)=>`
      <article class="card row-card"><div><strong>${i+1}. ${esc(s.name)}</strong>
      <div class="meta">${esc([s.number?`Nº ${s.number}`:"",s.notes].filter(Boolean).join(" · "))}</div></div>
      <div class="actions" style="margin:0"><button class="btn small secondary" data-edit-student="${esc(s.id)}" type="button">Editar</button>
      <button class="btn small danger" data-delete-student="${esc(s.id)}" type="button">Excluir</button></div></article>`).join("")}</div>`
      : emptyBox("Nenhum aluno nesta turma", "Adicione um por um ou importe uma lista, um nome por linha.")}
  `;
  document.querySelector("#newStudent").addEventListener("click",()=>studentForm(null,cls.id));
  document.querySelector("#importStudents").addEventListener("click",()=>importStudentsForm(cls.id));
  target.querySelectorAll("[data-edit-student]").forEach(b=>b.addEventListener("click",()=>studentForm(byId(state.students,b.dataset.editStudent),cls.id)));
  target.querySelectorAll("[data-delete-student]").forEach(b=>b.addEventListener("click",()=>deleteStudent(b.dataset.deleteStudent)));
  if (scroll) target.scrollIntoView({ behavior:"smooth", block:"start" });
}
function classForm(cls=null) {
  openModal(cls ? "Editar turma" : "Nova turma", `
    <form id="classForm" class="form-grid">
      <label>Nome da turma<input name="name" required value="${esc(cls?.name||"")}" placeholder="Ex.: 8º ano A"></label>
      <label>Disciplina principal<select name="subjectId">${options(state.subjects,cls?.subjectId||"","Sem disciplina")}</select></label>
      <div class="form-grid two">
        <label>Turno<input name="shift" value="${esc(cls?.shift||"")}" placeholder="Manhã, tarde..."></label>
        <label>Sala / local<input name="room" value="${esc(cls?.room||"")}" placeholder="Laboratório 1"></label>
      </div>
      <label>Observações<textarea name="notes">${esc(cls?.notes||"")}</textarea></label>
      <button class="btn" type="submit">Salvar turma</button>
    </form>`);
  document.querySelector("#classForm").addEventListener("submit", e => {
    e.preventDefault();
    const data = formData(e.currentTarget);
    if (cls) Object.assign(cls,data); else { const created={id:uid(),...data}; state.classes.push(created); selectedClassId=created.id; }
    saveState("Turma salva."); closeModal(); renderClasses();
  });
}
function deleteClass(id) {
  const cls = byId(state.classes,id);
  confirmDelete("Excluir turma?", `A turma “${cls?.name}”, seus alunos, chamadas, notas e aulas vinculados serão excluídos.`, () => {
    const studentIds = state.students.filter(s=>s.classId===id).map(s=>s.id);
    state.classes = state.classes.filter(c=>c.id!==id);
    state.students = state.students.filter(s=>s.classId!==id);
    state.attendance = state.attendance.filter(a=>a.classId!==id);
    state.grades = state.grades.filter(g=>g.classId!==id && !studentIds.includes(g.studentId));
    state.lessons = state.lessons.filter(l=>l.classId!==id);
    if (selectedClassId===id) selectedClassId="";
    saveState("Turma excluída."); render();
  });
}
function studentForm(student=null, classId="") {
  openModal(student ? "Editar aluno" : "Novo aluno", `
    <form id="studentForm" class="form-grid">
      <label>Nome<input name="name" required value="${esc(student?.name||"")}"></label>
      <label>Turma<select name="classId" required>${options(state.classes,student?.classId||classId,"Selecione")}</select></label>
      <label>Número na chamada<input name="number" value="${esc(student?.number||"")}" inputmode="numeric"></label>
      <label>Observações<textarea name="notes">${esc(student?.notes||"")}</textarea></label>
      <button class="btn" type="submit">Salvar aluno</button>
    </form>`);
  document.querySelector("#studentForm").addEventListener("submit", e => {
    e.preventDefault(); const data=formData(e.currentTarget);
    if (student) { Object.assign(student,data); state.grades.forEach(g=>{if(g.studentId===student.id)g.classId=data.classId;}); } else state.students.push({id:uid(),...data});
    selectedClassId=data.classId; saveState("Aluno salvo."); closeModal(); renderClasses();
  });
}
function importStudentsForm(classId) {
  openModal("Importar lista de alunos", `
    <form id="importStudentsForm" class="form-grid">
      <p class="meta">Cole um nome por linha. Linhas vazias e nomes já existentes nesta turma serão ignorados.</p>
      <label>Nomes<textarea name="names" required placeholder="Ana Silva&#10;Bruno Souza&#10;Carla Lima" style="min-height:180px"></textarea></label>
      <button class="btn" type="submit">Importar alunos</button>
    </form>`);
  document.querySelector("#importStudentsForm").addEventListener("submit", e => {
    e.preventDefault();
    const existing = new Set(studentsOf(classId).map(s=>s.name.trim().toLowerCase()));
    const seen=new Set(existing);
    const names = formData(e.currentTarget).names.split(/\r?\n/).map(n=>n.trim()).filter(Boolean)
      .filter(n=>{ const key=n.toLowerCase(); if(seen.has(key)) return false; seen.add(key); return true; });
    names.forEach(name=>state.students.push({id:uid(),classId,name,number:"",notes:""}));
    saveState(`${names.length} aluno(s) importado(s).`); closeModal(); renderClasses();
  });
}
function deleteStudent(id) {
  const student=byId(state.students,id);
  confirmDelete("Excluir aluno?", `“${student?.name}” e suas notas serão excluídos. Registros antigos de chamada deixarão de mostrá-lo.`,()=>{
    state.students=state.students.filter(s=>s.id!==id);
    state.grades=state.grades.filter(g=>g.studentId!==id);
    state.attendance.forEach(a=>{ if(a.records) delete a.records[id]; });
    saveState("Aluno excluído."); render();
  });
}

function renderSubjects() {
  const term=filters.subjects.toLowerCase();
  const subjects=state.subjects.filter(s=>(s.name+" "+s.description).toLowerCase().includes(term))
    .sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
  viewEl.innerHTML=`
    ${sectionHead("Disciplinas","Vincule disciplinas às turmas e aulas",`<button class="btn" id="newSubject" type="button">Nova disciplina</button>`)}
    <div class="toolbar"><label>Buscar<input id="subjectSearch" value="${esc(filters.subjects)}" placeholder="Robótica, informática..."></label></div>
    ${subjects.length?`<div class="grid cards">${subjects.map(s=>{
      const linkedClasses=state.classes.filter(c=>c.subjectId===s.id);
      const lessonCount=state.lessons.filter(l=>l.subjectId===s.id).length;
      return `<article class="card"><div class="card-title"><div><h3><i class="dot" style="background:${esc(s.color)}"></i> ${esc(s.name)}</h3>
        <div class="meta">${linkedClasses.length} turma(s) · ${lessonCount} aula(s)</div></div></div>
        ${s.description?`<p class="meta">${esc(s.description)}</p>`:""}
        ${linkedClasses.length?`<div class="actions">${linkedClasses.map(c=>`<span class="pill gray">${esc(c.name)}</span>`).join("")}</div>`:""}
        <div class="actions"><button class="btn small secondary" data-edit-subject="${esc(s.id)}" type="button">Editar</button>
        <button class="btn small danger" data-delete-subject="${esc(s.id)}" type="button">Excluir</button></div></article>`;
    }).join("")}</div>`:emptyBox("Nenhuma disciplina encontrada","Cadastre disciplinas como Robótica e Informática.",`<button class="btn" id="newSubjectEmpty" type="button">Nova disciplina</button>`)}`;
  document.querySelector("#newSubject").addEventListener("click",()=>subjectForm());
  document.querySelector("#newSubjectEmpty")?.addEventListener("click",()=>subjectForm());
  document.querySelector("#subjectSearch").addEventListener("input",e=>{filters.subjects=e.target.value;renderSubjects();refocus("#subjectSearch");});
  viewEl.querySelectorAll("[data-edit-subject]").forEach(b=>b.addEventListener("click",()=>subjectForm(byId(state.subjects,b.dataset.editSubject))));
  viewEl.querySelectorAll("[data-delete-subject]").forEach(b=>b.addEventListener("click",()=>deleteSubject(b.dataset.deleteSubject)));
}
function subjectForm(subject=null) {
  openModal(subject?"Editar disciplina":"Nova disciplina",`
    <form id="subjectForm" class="form-grid">
      <label>Nome<input name="name" required value="${esc(subject?.name||"")}" placeholder="Ex.: Robótica"></label>
      <label>Cor<input name="color" type="color" value="${esc(subject?.color||"#4f46e5")}" style="height:52px;padding:6px"></label>
      <label>Descrição<textarea name="description">${esc(subject?.description||"")}</textarea></label>
      <div><label>Turmas vinculadas</label>
        <div class="check-list">${state.classes.length?state.classes.map(c=>`
          <label class="check-item"><input type="checkbox" name="classIds" value="${esc(c.id)}" ${subject&&c.subjectId===subject.id?"checked":""}> ${esc(c.name)}</label>`).join("")
          :`<span class="muted">Nenhuma turma cadastrada.</span>`}</div></div>
      <button class="btn" type="submit">Salvar disciplina</button>
    </form>`);
  document.querySelector("#subjectForm").addEventListener("submit",e=>{
    e.preventDefault();
    const fd=new FormData(e.currentTarget);
    const data={name:fd.get("name"),color:fd.get("color"),description:fd.get("description")};
    let saved=subject;
    if (saved) Object.assign(saved,data); else { saved={id:uid(),...data}; state.subjects.push(saved); }
    const linked=new Set(fd.getAll("classIds"));
    state.classes.forEach(c=>{
      if (linked.has(c.id)) c.subjectId=saved.id;
      else if (c.subjectId===saved.id) c.subjectId="";
    });
    saveState("Disciplina salva."); closeModal(); renderSubjects();
  });
}
function deleteSubject(id) {
  const subject=byId(state.subjects,id);
  confirmDelete("Excluir disciplina?",`“${subject?.name}” será removida. Turmas e aulas serão apenas desvinculadas, sem exclusão.`,()=>{
    state.subjects=state.subjects.filter(s=>s.id!==id);
    state.classes.forEach(c=>{if(c.subjectId===id)c.subjectId="";});
    state.lessons.forEach(l=>{if(l.subjectId===id)l.subjectId="";});
    saveState("Disciplina excluída."); render();
  });
}

function renderAttendance() {
  if (!selectedClassId && state.classes[0]) selectedClassId=state.classes[0].id;
  const date = filters.attendanceDate || toISODate(new Date());
  filters.attendanceDate=date;
  const students=studentsOf(selectedClassId);
  const existing=state.attendance.find(a=>a.classId===selectedClassId&&a.date===date);
  attendanceDraft={};
  students.forEach(s=>attendanceDraft[s.id]=existing?.records?.[s.id]||"present");
  const history=state.attendance
    .filter(a=>!filters.attendanceHistoryClass||a.classId===filters.attendanceHistoryClass)
    .sort((a,b)=>b.date.localeCompare(a.date));
  viewEl.innerHTML=`
    ${sectionHead("Chamada","Presente, falta ou falta justificada")}
    ${state.classes.length?`
      <div class="toolbar">
        <label>Turma<select id="attendanceClass">${options(state.classes,selectedClassId,"Selecione")}</select></label>
        <label>Data<input id="attendanceDate" type="date" value="${esc(date)}"></label>
      </div>
      <section class="card">
        <div class="card-title"><div><h3>${esc(className(selectedClassId))}</h3><div class="meta">${formatDate(date)} · ${students.length} aluno(s)</div></div>
        <span class="pill ${existing?"green":"amber"}">${existing?"Chamada salva":"Nova chamada"}</span></div>
        ${students.length?`<div id="attendanceList">${students.map(s=>`
          <div class="attendance-row"><strong>${esc(s.name)}</strong>
            <div class="segmented" role="group" aria-label="Presença de ${esc(s.name)}">
              ${[["present","P"],["absent","F"],["justified","J"]].map(([status,label])=>`
                <button type="button" data-attendance-student="${esc(s.id)}" data-status="${status}"
                  class="${attendanceDraft[s.id]===status?"active":""}" aria-label="${status==="present"?"Presente":status==="absent"?"Falta":"Justificada"}">${label}</button>`).join("")}
            </div></div>`).join("")}</div>
          <label style="margin-top:14px">Observações<textarea id="attendanceNotes">${esc(existing?.notes||"")}</textarea></label>
          <div class="actions"><button class="btn" id="saveAttendance" type="button">Salvar chamada</button>
          <button class="btn secondary" id="allPresent" type="button">Todos presentes</button></div>`
          :emptyBox("Turma sem alunos","Adicione alunos na aba Turmas antes da chamada.")}
      </section>`
      :emptyBox("Cadastre uma turma primeiro","A chamada fica disponível depois de cadastrar turma e alunos.",`<button class="btn" data-go="classes" type="button">Ir para Turmas</button>`)}
    ${sectionHead("Histórico de chamadas","")}
    <div class="toolbar"><label>Filtrar por turma<select id="historyClass">${options(state.classes,filters.attendanceHistoryClass,"Todas as turmas")}</select></label></div>
    ${history.length?`<div class="list">${history.map(a=>{
      const values=Object.values(a.records||{});
      const p=values.filter(v=>v==="present").length,f=values.filter(v=>v==="absent").length,j=values.filter(v=>v==="justified").length;
      return `<article class="card row-card"><div><strong>${esc(className(a.classId))}</strong>
        <div class="meta">${formatDate(a.date)} · ${p} presente(s) · ${f} falta(s) · ${j} justificada(s)</div>
        ${a.notes?`<div class="meta">${esc(a.notes)}</div>`:""}</div>
        <div class="actions" style="margin:0"><button class="btn small secondary" data-edit-attendance="${esc(a.id)}" type="button">Abrir</button>
        <button class="btn small danger" data-delete-attendance="${esc(a.id)}" type="button">Excluir</button></div></article>`;
    }).join("")}</div>`:emptyBox("Nenhuma chamada registrada","O histórico aparecerá aqui.")}
  `;
  bindCommon();
  document.querySelector("#attendanceClass")?.addEventListener("change",e=>{selectedClassId=e.target.value;renderAttendance();});
  document.querySelector("#attendanceDate")?.addEventListener("change",e=>{filters.attendanceDate=e.target.value;renderAttendance();});
  document.querySelector("#historyClass").addEventListener("change",e=>{filters.attendanceHistoryClass=e.target.value;renderAttendance();});
  viewEl.querySelectorAll("[data-attendance-student]").forEach(btn=>btn.addEventListener("click",()=>{
    attendanceDraft[btn.dataset.attendanceStudent]=btn.dataset.status;
    btn.parentElement.querySelectorAll("button").forEach(b=>b.classList.toggle("active",b===btn));
  }));
  document.querySelector("#allPresent")?.addEventListener("click",()=>{
    students.forEach(s=>attendanceDraft[s.id]="present"); renderAttendance();
  });
  document.querySelector("#saveAttendance")?.addEventListener("click",()=>{
    const notes=document.querySelector("#attendanceNotes").value;
    const record=state.attendance.find(a=>a.classId===selectedClassId&&a.date===date);
    if (record) Object.assign(record,{records:{...attendanceDraft},notes});
    else state.attendance.push({id:uid(),classId:selectedClassId,date,records:{...attendanceDraft},notes});
    saveState("Chamada salva."); renderAttendance();
  });
  viewEl.querySelectorAll("[data-edit-attendance]").forEach(b=>b.addEventListener("click",()=>{
    const a=byId(state.attendance,b.dataset.editAttendance); selectedClassId=a.classId; filters.attendanceDate=a.date; renderAttendance(); window.scrollTo({top:0,behavior:"smooth"});
  }));
  viewEl.querySelectorAll("[data-delete-attendance]").forEach(b=>b.addEventListener("click",()=>{
    confirmDelete("Excluir chamada?","Este registro de chamada será excluído.",()=>{
      state.attendance=state.attendance.filter(a=>a.id!==b.dataset.deleteAttendance); saveState("Chamada excluída."); renderAttendance();
    });
  }));
}

function gradePercent(g) { return Number(g.maxScore)>0 ? (Number(g.score)/Number(g.maxScore))*10 : 0; }
function renderGrades() {
  const term=filters.gradesSearch.toLowerCase();
  const grades=state.grades.filter(g=>
    (!filters.gradesClass||g.classId===filters.gradesClass) &&
    [studentName(g.studentId),g.title,g.type,className(g.classId)].join(" ").toLowerCase().includes(term))
    .sort((a,b)=>b.date.localeCompare(a.date));
  const averageStudents=state.students.filter(s=>!filters.gradesClass||s.classId===filters.gradesClass)
    .sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
  viewEl.innerHTML=`
    ${sectionHead("Notas e atividades","Médias convertidas para escala de 0 a 10",`<button class="btn" id="newGrade" type="button">Lançar nota</button>`)}
    <div class="toolbar">
      <label>Buscar<input id="gradeSearch" value="${esc(filters.gradesSearch)}" placeholder="Aluno ou atividade"></label>
      <label>Turma<select id="gradeClass">${options(state.classes,filters.gradesClass,"Todas as turmas")}</select></label>
    </div>
    ${sectionHead("Média por aluno","")}
    ${averageStudents.length?`<div class="table-wrap"><table><thead><tr><th>Aluno</th><th>Turma</th><th>Atividades</th><th>Média</th></tr></thead>
      <tbody>${averageStudents.map(s=>{
        const own=state.grades.filter(g=>g.studentId===s.id);
        const avg=own.length?own.reduce((sum,g)=>sum+gradePercent(g),0)/own.length:null;
        return `<tr><td><strong>${esc(s.name)}</strong></td><td>${esc(className(s.classId))}</td><td>${own.length}</td>
          <td>${avg===null?'<span class="muted">—</span>':`<span class="pill ${avg>=6?"green":avg>=4?"amber":"red"}">${avg.toFixed(1).replace(".",",")}</span>`}</td></tr>`;
      }).join("")}</tbody></table></div>`
      :emptyBox("Nenhum aluno cadastrado","Cadastre turmas e alunos para lançar notas.")}
    ${sectionHead("Lançamentos","")}
    ${grades.length?`<div class="list">${grades.map(g=>`
      <article class="card row-card"><div><strong>${esc(g.title)}</strong>
        <div class="meta">${esc(studentName(g.studentId))} · ${esc(className(g.classId))} · ${formatDate(g.date)}${g.type?` · ${esc(g.type)}`:""}</div>
        ${g.notes?`<div class="meta">${esc(g.notes)}</div>`:""}</div>
        <div style="text-align:right"><span class="pill">${esc(g.score)} / ${esc(g.maxScore)}</span>
        <div class="actions"><button class="btn small secondary" data-edit-grade="${esc(g.id)}" type="button">Editar</button>
        <button class="btn small danger" data-delete-grade="${esc(g.id)}" type="button">Excluir</button></div></div></article>`).join("")}</div>`
      :emptyBox("Nenhuma nota encontrada","Lance a primeira nota ou ajuste os filtros.")}
  `;
  document.querySelector("#newGrade").addEventListener("click",()=>gradeForm());
  document.querySelector("#gradeSearch").addEventListener("input",e=>{filters.gradesSearch=e.target.value;renderGrades();refocus("#gradeSearch");});
  document.querySelector("#gradeClass").addEventListener("change",e=>{filters.gradesClass=e.target.value;renderGrades();});
  viewEl.querySelectorAll("[data-edit-grade]").forEach(b=>b.addEventListener("click",()=>gradeForm(byId(state.grades,b.dataset.editGrade))));
  viewEl.querySelectorAll("[data-delete-grade]").forEach(b=>b.addEventListener("click",()=>{
    confirmDelete("Excluir nota?","Este lançamento será excluído e a média será recalculada.",()=>{
      state.grades=state.grades.filter(g=>g.id!==b.dataset.deleteGrade); saveState("Nota excluída."); renderGrades();
    });
  }));
}
function gradeForm(grade=null) {
  if (!state.students.length) { toast("Cadastre alunos antes de lançar notas."); setView("classes"); return; }
  const studentOptions=state.students.slice().sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"))
    .map(s=>`<option value="${esc(s.id)}" ${grade?.studentId===s.id?"selected":""}>${esc(s.name)} · ${esc(className(s.classId))}</option>`).join("");
  openModal(grade?"Editar nota":"Lançar nota",`
    <form id="gradeForm" class="form-grid">
      <label>Aluno<select name="studentId" required>${studentOptions}</select></label>
      <label>Atividade / avaliação<input name="title" required value="${esc(grade?.title||"")}" placeholder="Ex.: Projeto de robótica"></label>
      <div class="form-grid two">
        <label>Nota<input name="score" type="number" step="0.1" min="0" required value="${esc(grade?.score??"")}"></label>
        <label>Nota máxima<input name="maxScore" type="number" step="0.1" min="0.1" required value="${esc(grade?.maxScore??10)}"></label>
        <label>Data<input name="date" type="date" required value="${esc(grade?.date||toISODate(new Date()))}"></label>
        <label>Tipo<input name="type" value="${esc(grade?.type||"")}" placeholder="Prova, trabalho..."></label>
      </div>
      <label>Observações<textarea name="notes">${esc(grade?.notes||"")}</textarea></label>
      <button class="btn" type="submit">Salvar nota</button>
    </form>`);
  document.querySelector("#gradeForm").addEventListener("submit",e=>{
    e.preventDefault(); const data=formData(e.currentTarget);
    if (Number(data.score)<0 || Number(data.score)>Number(data.maxScore)) { toast('A nota precisa estar entre 0 e a nota máxima.'); return; }
    data.classId=byId(state.students,data.studentId)?.classId||"";
    if (grade) Object.assign(grade,data); else state.grades.push({id:uid(),...data});
    saveState("Nota salva."); closeModal(); renderGrades();
  });
}

function filteredLessons() {
  const today=toISODate(new Date());
  const term=filters.lessonsSearch.toLowerCase();
  return state.lessons.filter(l=>{
    if (filters.lessonsSubject&&l.subjectId!==filters.lessonsSubject) return false;
    if (filters.lessonsClass&&l.classId!==filters.lessonsClass) return false;
    if (filters.lessonsStatus&&l.status!==filters.lessonsStatus) return false;
    if (filters.lessonsPeriod==="upcoming"&&l.date<today) return false;
    if (filters.lessonsPeriod==="past"&&l.date>=today) return false;
    if (filters.lessonsPeriod==="today"&&l.date!==today) return false;
    return [l.title,l.content,l.objectives,l.materials,className(l.classId),subjectName(l.subjectId)].join(" ").toLowerCase().includes(term);
  }).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}
function renderLessons() {
  const lessons=filteredLessons();
  viewEl.innerHTML=`
    ${sectionHead("Aulas e conteúdos","Planejamento e registro do conteúdo ministrado",`<button class="btn" id="newLesson" type="button">Nova aula</button>`)}
    <div class="toolbar wide">
      <label>Buscar<input id="lessonSearch" value="${esc(filters.lessonsSearch)}" placeholder="Tema ou conteúdo"></label>
      <label>Disciplina<select id="lessonSubject">${options(state.subjects,filters.lessonsSubject,"Todas")}</select></label>
      <label>Turma<select id="lessonClass">${options(state.classes,filters.lessonsClass,"Todas")}</select></label>
      <label>Status<select id="lessonStatus">
        <option value="">Todos</option>
        ${["planned","taught","cancelled"].map(s=>`<option value="${s}" ${filters.lessonsStatus===s?"selected":""}>${statusLabel(s)}</option>`).join("")}
      </select></label>
      <label>Período<select id="lessonPeriod">
        ${[["all","Todos"],["today","Hoje"],["upcoming","Próximas"],["past","Passadas"]].map(([v,l])=>`<option value="${v}" ${filters.lessonsPeriod===v?"selected":""}>${l}</option>`).join("")}
      </select></label>
    </div>
    ${lessons.length?`<div class="grid cards">${lessons.map(lessonCard).join("")}</div>`
      :emptyBox("Nenhuma aula encontrada","Planeje uma aula ou ajuste os filtros.",`<button class="btn" id="newLessonEmpty" type="button">Nova aula</button>`)}
  `;
  document.querySelector("#newLesson").addEventListener("click",()=>lessonForm());
  document.querySelector("#newLessonEmpty")?.addEventListener("click",()=>lessonForm());
  const bind=(selector,key)=>document.querySelector(selector).addEventListener("change",e=>{filters[key]=e.target.value;renderLessons();});
  bind("#lessonSubject","lessonsSubject"); bind("#lessonClass","lessonsClass"); bind("#lessonStatus","lessonsStatus"); bind("#lessonPeriod","lessonsPeriod");
  document.querySelector("#lessonSearch").addEventListener("input",e=>{filters.lessonsSearch=e.target.value;renderLessons();refocus("#lessonSearch");});
  bindCommon();
}
function lessonForm(lesson=null, presetDate="") {
  if (!state.classes.length) { toast("Cadastre uma turma antes de planejar aulas."); setView("classes"); return; }
  const classId=lesson?.classId||selectedClassId||state.classes[0].id;
  const subjectId=lesson?.subjectId||byId(state.classes,classId)?.subjectId||"";
  openModal(lesson?"Editar aula":"Nova aula",`
    <form id="lessonForm" class="form-grid">
      <label>Título / tema<input name="title" required value="${esc(lesson?.title||"")}" placeholder="Ex.: Sensores e motores"></label>
      <div class="form-grid two">
        <label>Turma<select name="classId" id="lessonClassInput" required>${options(state.classes,classId,"Selecione")}</select></label>
        <label>Disciplina<select name="subjectId" id="lessonSubjectInput">${options(state.subjects,subjectId,"Sem disciplina")}</select></label>
        <label>Data<input name="date" type="date" required value="${esc(lesson?.date||presetDate||toISODate(new Date()))}"></label>
        <label>Horário<input name="time" type="time" value="${esc(lesson?.time||"")}"></label>
      </div>
      <label>Status<select name="status">
        ${["planned","taught","cancelled"].map(s=>`<option value="${s}" ${(lesson?.status||"planned")===s?"selected":""}>${statusLabel(s)}</option>`).join("")}
      </select></label>
      <label>Conteúdo<textarea name="content" placeholder="Conteúdo planejado ou efetivamente ministrado">${esc(lesson?.content||"")}</textarea></label>
      <label>Objetivos<textarea name="objectives">${esc(lesson?.objectives||"")}</textarea></label>
      <label>Materiais<textarea name="materials">${esc(lesson?.materials||"")}</textarea></label>
      <label>Observações<textarea name="notes">${esc(lesson?.notes||"")}</textarea></label>
      <button class="btn" type="submit">Salvar aula</button>
    </form>`);
  document.querySelector("#lessonClassInput").addEventListener("change",e=>{
    const subjectInput=document.querySelector("#lessonSubjectInput");
    if (!subjectInput.value) subjectInput.value=byId(state.classes,e.target.value)?.subjectId||"";
  });
  document.querySelector("#lessonForm").addEventListener("submit",e=>{
    e.preventDefault(); const data=formData(e.currentTarget);
    if (!data.subjectId) data.subjectId=byId(state.classes,data.classId)?.subjectId||"";
    if (lesson) Object.assign(lesson,data); else state.lessons.push({id:uid(),...data});
    selectedCalendarDate=data.date; saveState("Aula salva."); closeModal(); render();
  });
}
function deleteLesson(id) {
  const lesson=byId(state.lessons,id);
  confirmDelete("Excluir aula?",`“${lesson?.title||"Aula"}” será excluída do planejamento e do calendário.`,()=>{
    state.lessons=state.lessons.filter(l=>l.id!==id); saveState("Aula excluída."); render();
  });
}

function renderCalendar() {
  const year=calendarCursor.getFullYear(), month=calendarCursor.getMonth();
  const first=new Date(year,month,1);
  const start=new Date(year,month,1-first.getDay());
  const today=toISODate(new Date());
  const lessons=state.lessons.filter(l=>!filters.calendarSubject||l.subjectId===filters.calendarSubject);
  const byDate={};
  lessons.forEach(l=>{(byDate[l.date] ||= []).push(l);});
  const days=Array.from({length:42},(_,i)=>{
    const date=new Date(start.getFullYear(),start.getMonth(),start.getDate()+i);
    const iso=toISODate(date);
    const dayLessons=(byDate[iso]||[]).slice(0,4);
    return `<button type="button" class="day ${date.getMonth()!==month?"other":""} ${iso===today?"today":""} ${iso===selectedCalendarDate?"selected":""}"
      data-calendar-day="${iso}" aria-label="${formatDate(iso)}, ${byDate[iso]?.length||0} aula(s)">
      <span class="day-number">${date.getDate()}</span>
      <span class="day-dots">${dayLessons.map(l=>{
        const subject=byId(state.subjects,l.subjectId);
        const color=l.status==="cancelled"?"#dc2626":subject?.color||"#4f46e5";
        return `<i style="background:${esc(color)};opacity:${l.status==="taught"?1:.45}"></i>`;
      }).join("")}</span></button>`;
  }).join("");
  const selectedLessons=(byDate[selectedCalendarDate]||[]).sort((a,b)=>a.time.localeCompare(b.time));
  viewEl.innerHTML=`
    <div class="calendar-head">
      <button class="btn ghost small" id="prevMonth" type="button" aria-label="Mês anterior">‹</button>
      <h2>${calendarCursor.toLocaleDateString("pt-BR",{month:"long",year:"numeric"})}</h2>
      <button class="btn ghost small" id="nextMonth" type="button" aria-label="Próximo mês">›</button>
    </div>
    <div class="toolbar">
      <label>Disciplina<select id="calendarSubject">${options(state.subjects,filters.calendarSubject,"Todas")}</select></label>
      <label>&nbsp;<button class="btn secondary" id="calendarToday" type="button">Hoje</button></label>
    </div>
    <div class="weekdays">${["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"].map(d=>`<span>${d}</span>`).join("")}</div>
    <div class="calendar-grid">${days}</div>
    <p class="meta" style="margin-top:10px">Pontos sólidos: ministradas · pontos claros: planejadas · vermelho: canceladas.</p>
    ${sectionHead(formatDate(selectedCalendarDate),`${selectedLessons.length} aula(s) neste dia`,
      `<button class="btn small" id="newLessonOnDay" type="button">Nova aula neste dia</button>`)}
    ${selectedLessons.length?`<div class="list">${selectedLessons.map(lessonCard).join("")}</div>`
      :emptyBox("Nenhuma aula neste dia","Use o botão acima para planejar uma aula nesta data.")}
  `;
  document.querySelector("#prevMonth").addEventListener("click",()=>{calendarCursor=addMonths(calendarCursor,-1);renderCalendar();});
  document.querySelector("#nextMonth").addEventListener("click",()=>{calendarCursor=addMonths(calendarCursor,1);renderCalendar();});
  document.querySelector("#calendarToday").addEventListener("click",()=>{
    calendarCursor=startOfMonth(new Date()); selectedCalendarDate=toISODate(new Date()); renderCalendar();
  });
  document.querySelector("#calendarSubject").addEventListener("change",e=>{filters.calendarSubject=e.target.value;renderCalendar();});
  document.querySelector("#newLessonOnDay").addEventListener("click",()=>lessonForm(null,selectedCalendarDate));
  viewEl.querySelectorAll("[data-calendar-day]").forEach(b=>b.addEventListener("click",()=>{
    selectedCalendarDate=b.dataset.calendarDay;
    calendarCursor=startOfMonth(parseISODate(selectedCalendarDate));
    renderCalendar();
  }));
  bindCommon();
}

function bindCommon() {
  viewEl.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.go)));
  viewEl.querySelectorAll("[data-new-lesson]").forEach(b=>b.addEventListener("click",()=>lessonForm()));
  viewEl.querySelectorAll("[data-edit-lesson]").forEach(b=>b.addEventListener("click",()=>lessonForm(byId(state.lessons,b.dataset.editLesson))));
  viewEl.querySelectorAll("[data-delete-lesson]").forEach(b=>b.addEventListener("click",()=>deleteLesson(b.dataset.deleteLesson)));
}

function exportBackup() {
  const payload={app:"app-das-aulas-pwa",version:1,exportedAt:new Date().toISOString(),data:state};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url; a.download=`app-das-aulas-backup-${toISODate(new Date())}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast("Backup exportado.");
}
backupFileEl.addEventListener("change",async()=>{
  const file=backupFileEl.files?.[0];
  backupFileEl.value="";
  if (!file) return;
  try {
    const parsed=JSON.parse(await file.text());
    const imported=normalizeState(parsed.data||parsed);
    const total=Object.values(imported).reduce((sum,list)=>sum+list.length,0);
    confirmDelete("Importar backup?",`Isso substituirá todos os dados atuais deste aparelho por ${total} registro(s) do arquivo. Exporte um backup antes se quiser guardar o estado atual.`,()=>{
      state=imported; selectedClassId=state.classes[0]?.id||""; saveState("Backup importado."); render();
    });
    const btn=document.querySelector("#confirmDeleteBtn");
    if (btn) btn.textContent="Importar e substituir";
  } catch { toast("Arquivo de backup inválido."); }
});

function updateConnectionBadge() {
  const badge=document.querySelector("#connectionBadge");
  badge.textContent=navigator.onLine?"Online":"Offline";
  badge.classList.toggle("offline",!navigator.onLine);
}
document.querySelectorAll("[data-nav]").forEach(btn=>btn.addEventListener("click",()=>setView(btn.dataset.nav)));
window.addEventListener("online",()=>{updateConnectionBadge();toast("Conexão restabelecida.");});
window.addEventListener("offline",()=>{updateConnectionBadge();toast("Você está offline. O app continua funcionando.");});
updateConnectionBadge();
setView("home");

if ("serviceWorker" in navigator) {
  window.addEventListener("load",()=>{
    navigator.serviceWorker.register("./service-worker.js").catch(()=>{});
  });
}
