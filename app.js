// =====================================================================
// EMA - Ekiwa Music Academy :: versión B estática (GitHub Pages + Firebase)
// Reescritura del Flask original (app.py + sheets_db.py) como SPA estática.
// Auth: Firebase Authentication (correo/contraseña).
// Datos: Firebase Realtime Database, nodo raíz /ema.
// =====================================================================
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  createUserWithEmailAndPassword, deleteUser, updatePassword, sendPasswordResetEmail,
  EmailAuthProvider, reauthenticateWithCredential
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getDatabase, ref, onValue, get, set, update, remove
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

// ---------------------------------------------------------------------
// TODO — CONFIGURACIÓN DE FIREBASE (paso pendiente, no inventar valores):
// 1. Crea el proyecto Firebase NUEVO e independiente "ema-ekiwa-music-academy"
//    (Spark, RTDB en us-central1, Auth correo/contraseña habilitado).
// 2. En la consola: Configuración del proyecto > Tus apps > app web, copia
//    el objeto firebaseConfig y pégalo aquí en lugar de null.
//    La apiKey es pública por diseño (va en la página); lo que protege la
//    base son las reglas de RTDB (ver firebase-rules.json).
// 3. Sube firebase-rules.json a la consola (Realtime Database > Reglas).
// ---------------------------------------------------------------------
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA5jGVCRmPu3pPzRjVhhloogAAPFfd4iXg",
  authDomain: "ema-ekiwa-music-academy.firebaseapp.com",
  databaseURL: "https://ema-ekiwa-music-academy-default-rtdb.firebaseio.com",
  projectId: "ema-ekiwa-music-academy",
  storageBucket: "ema-ekiwa-music-academy.firebasestorage.app",
  messagingSenderId: "989560201681",
  appId: "1:989560201681:web:00e272f9f6f82948ef00f0"
};

const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const ROLE_LABELS = { director: 'Director', admin: 'Administrador', teacher: 'Maestro', student: 'Alumno' };
// --- Modalidad del maestro (2026-12-09, Tony) ---
// teachers.modality: 'presencial' | 'en_linea' | 'ambos'. Maestros viejos sin el campo = Presencial.
const MODALITY_LABELS = { presencial: 'Presencial', en_linea: 'En línea', ambos: 'Ambos' };
const MODALITY_BADGE_CLASS = { presencial: 'bg-primary', en_linea: 'bg-success', ambos: 'bg-info text-dark' };
const modalityOf = (t) => ['presencial', 'en_linea', 'ambos'].includes(t && t.modality) ? t.modality : 'presencial';
const modalityBadge = (t) => { const m = modalityOf(t); return `<span class="badge ${MODALITY_BADGE_CLASS[m]}">${MODALITY_LABELS[m]}</span>`; };
// Nodos RTDB (espejo de las 8 hojas de Google Sheets del original).
const COLLECTIONS = ['users', 'teachers', 'students', 'teacherStudent', 'schedules', 'passwordRequests', 'trialClasses', 'payments', 'specialties', 'cursos', 'modulos', 'capitulos', 'inscripciones', 'logros', 'avances', 'diplomas', 'recitales', 'vistos'];
const SCHEMAS = {
  users: ['id', 'username', 'password_hash', 'role', 'is_active', 'created_at', 'teacher_id', 'student_id'],
  teachers: ['id', 'user_id', 'full_name', 'phone', 'email', 'specialty', 'bio', 'modality', 'created_at'],
  specialties: ['id', 'name', 'created_by', 'created_at'],
  cursos: ['id', 'title', 'specialty', 'teacher_id', 'description', 'created_by', 'created_at'],
  modulos: ['id', 'curso_id', 'title', 'description', 'created_at'],
  capitulos: ['id', 'modulo_id', 'curso_id', 'title', 'description', 'drive_url', 'drive_file_id', 'created_at'],
  inscripciones: ['id', 'student_id', 'curso_id', 'created_by', 'created_at'],
  logros: ['id', 'specialty', 'title', 'created_by', 'created_at'],
  avances: ['id', 'student_id', 'logro_id', 'checked_by', 'checked_at'],
  diplomas: ['id', 'student_id', 'specialty', 'title', 'date', 'created_by', 'created_at'],
  recitales: ['id', 'student_id', 'name', 'date', 'created_by', 'created_at'],
  vistos: ['id', 'student_id', 'capitulo_id', 'checked_by', 'checked_at'],
  students: ['id', 'user_id', 'full_name', 'phone', 'email', 'birthdate', 'parent_name', 'parent_phone', 'parent_email', 'notes', 'created_at'],
  teacherStudent: ['teacher_id', 'student_id', 'assigned_at'],
  schedules: ['id', 'teacher_id', 'student_id', 'group_name', 'day_of_week', 'start_time', 'end_time', 'room', 'notes', 'created_at'],
  passwordRequests: ['id', 'user_id', 'username', 'status', 'created_at', 'resolved_at'],
  trialClasses: ['id', 'teacher_id', 'prospect_name', 'phone', 'date', 'start_time', 'end_time', 'notes', 'status', 'created_at', 'confirmed_at', 'confirmed_by'],
  payments: ['id', 'student_id', 'period', 'status', 'declared_at', 'paid_at', 'confirmed_by', 'notes']
};
// Dominio ficticio para cuentas que se crean solo con usuario (sin correo real).
// El login acepta el usuario tal cual; por dentro se usa usuario@ema.local.
// Si al crear la cuenta se anota un correo real, ese correo es el de Auth y
// la recuperación de contraseña por correo sí funciona.
const PLACEHOLDER_DOMAIN = 'ema.local';

// ---------------- Estado ----------------
let app = null, auth = null, db = null;
let configured = false;
let fbUser = null;          // usuario de Firebase Auth
let profile = null;         // registro en /ema/users (o null si no tiene perfil)
let data = {};              // colecciones RTDB en memoria (escucha en vivo)
let dataLoaded = false;
let editingTeacherId = null; // id del maestro en edición (vista Maestros)
let selectedCourseId = null; // curso abierto en la vista Cursos
let selectedChapterId = null; // capítulo en reproducción en la vista Cursos
let editingCourseId = null; // curso en edición (vista Cursos, director)
let editingModuleId = null; // módulo en edición (detalle del curso)
let editingChapterId = null; // capítulo en edición (detalle del curso)
let profileStudentId = null; // alumno con el perfil abierto (vista Alumnos)
// Usuario de acceso a partir del nombre del alumno: sin espacios ni acentos, en minúsculas. Si ya existe, se agrega un número.
function usernameFromName(name) {
  let base = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (!base) base = 'alumno';
  let uname = base, n = 2;
  while (allRecords('users').some((u) => u.username === uname)) { uname = base + n; n++; }
  return uname;
}
// --- Progreso del alumno (2026-12-09, Tony) ---
// Los logros viven dentro de la etiqueta del instrumento (los crea el director/admin) y el avance se guarda por alumno+logro, SIN maestro: si el alumno cambia de maestro o de instrumento, sus logros palomeados se quedan guardados. Diplomas y recitales son su propio historial, aparte de los logros.
const logrosOf = (spec) => allRecords('logros').filter((l) => String(l.specialty) === String(spec)).sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
const avanceOf = (studentId, logroId) => allRecords('avances').find((a) => String(a.student_id) === String(studentId) && String(a.logro_id) === String(logroId)) || null;
// Especialidades con progreso para un alumno: las de sus maestros actuales + las que ya tienen avances guardados (cambio de instrumento o maestro).
function progressSpecialties(studentId) {
  const names = new Set(studentTeachers(studentId).map((t) => t.specialty).filter(Boolean));
  for (const a of allRecords('avances').filter((x) => String(x.student_id) === String(studentId))) {
    const l = getById('logros', a.logro_id);
    if (l && l.specialty) names.add(l.specialty);
  }
  return [...names];
}
// Lista de logros con su estado, agrupada por especialidad. canCheck: el maestro/director los palomea; el alumno solo los ve.
function progressHtml(studentId, canCheck, onlySpecialty = null) {
  const specs = progressSpecialties(studentId).filter((n) => !onlySpecialty || n === onlySpecialty);
  if (!specs.length) return '<p class="text-muted small mb-0">Sin logros definidos para sus instrumentos todavía. El director los crea dentro de cada etiqueta en Maestros.</p>';
  return specs.map((spec) => {
    const items = logrosOf(spec);
    if (!items.length) return '';
    const done = items.filter((l) => avanceOf(studentId, l.id)).length;
    const rows = items.map((l) => {
      const av = avanceOf(studentId, l.id);
      return `<li class="list-group-item d-flex justify-content-between align-items-center py-1"><label class="form-check-label mb-0"><input type="checkbox" class="form-check-input me-1" ${av ? 'checked' : ''} ${canCheck ? '' : 'disabled'} onchange="EMA.toggleAvance(${studentId}, ${l.id}, this.checked)"> ${esc(l.title)}</label>${av ? `<span class="text-muted small">${esc((av.checked_at || '').slice(0, 10))} · ${esc(av.checked_by || '')}</span>` : ''}</li>`;
    }).join('');
    return `<div class="mt-2"><strong>${esc(spec)}</strong> <span class="text-muted small">${done}/${items.length} logros</span><ul class="list-group mt-1">${rows}</ul></div>`;
  }).join('');
}
// Historial de diplomas y recitales de un alumno, aparte de los logros. canManage: el director los registra y los quita.
function diplomasHtml(studentId, canManage) {
  const dips = allRecords('diplomas').filter((d) => String(d.student_id) === String(studentId)).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const recs = allRecords('recitales').filter((r) => String(r.student_id) === String(studentId)).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const specOpts = allRecords('specialties').map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('');
  const dipRows = dips.map((d) => `<li class="list-group-item d-flex justify-content-between align-items-center py-1"><span>${esc(d.title)} <span class="text-muted small">· ${esc(d.specialty || '')} · ${esc(d.date || '')}</span></span>${canManage ? `<a href="#" class="text-danger text-decoration-none" onclick="EMA.deleteDiploma(${d.id});return false;">&times;</a>` : ''}</li>`).join('') || '<li class="list-group-item text-muted py-1">Sin diplomas todavía.</li>';
  const recRows = recs.map((r) => `<li class="list-group-item d-flex justify-content-between align-items-center py-1"><span>${esc(r.name)} <span class="text-muted small">· ${esc(r.date || '')}</span></span>${canManage ? `<a href="#" class="text-danger text-decoration-none" onclick="EMA.deleteRecital(${r.id});return false;">&times;</a>` : ''}</li>`).join('') || '<li class="list-group-item text-muted py-1">Sin recitales todavía.</li>';
  const forms = canManage ? `<form class="row g-2 mt-2" onsubmit="return EMA.createDiploma(event)"><input type="hidden" name="student_id" value="${studentId}"><div class="col-md-4"><select name="specialty" class="form-select">${specOpts}</select></div><div class="col-md-4"><input name="title" class="form-control" placeholder="Diploma, ej. Diploma de Batería" required></div><div class="col-md-2"><input name="date" type="date" class="form-control"></div><div class="col-md-2"><button class="btn btn-outline-primary w-100" type="submit">Registrar diploma</button></div></form>
  <form class="row g-2 mt-2" onsubmit="return EMA.createRecital(event)"><input type="hidden" name="student_id" value="${studentId}"><div class="col-md-6"><input name="name" class="form-control" placeholder="Recital, ej. Recital de fin de año" required></div><div class="col-md-2"><input name="date" type="date" class="form-control"></div><div class="col-md-2"><button class="btn btn-outline-primary w-100" type="submit">Registrar recital</button></div></form>` : '';
  return `<div class="mt-2"><strong>Diplomas</strong><ul class="list-group mt-1">${dipRows}</ul></div><div class="mt-2"><strong>Recitales</strong><ul class="list-group mt-1">${recRows}</ul></div>${forms}`;
}
let payPeriod = new Date().toISOString().slice(0, 7); // YYYY-MM actual

// ---------------- Utilidades ----------------
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nowIso = () => new Date().toISOString();
const currentPeriod = () => new Date().toISOString().slice(0, 7);
const periodLabel = (p) => {
  try { const [y, m] = String(p).split('-'); return `${MESES[parseInt(m, 10) - 1]} ${y}`; } catch { return String(p); }
};
const monthLabel = (dateStr) => {
  try { const d = new Date(String(dateStr).slice(0, 10) + 'T00:00:00'); return `${MESES[d.getMonth()]} ${d.getFullYear()}`; } catch { return 'Sin fecha'; }
};
const strToBool = (v) => v === true || ['TRUE', '1', 'YES', 'SI', 'SÍ'].includes(String(v).trim().toUpperCase());
const isPlaceholderEmail = (email) => String(email || '').toLowerCase().endsWith('@' + PLACEHOLDER_DOMAIN);
function authEmailFor(username) {
  const u = String(username || '').trim();
  return u.includes('@') ? u : `${u.toLowerCase()}@${PLACEHOLDER_DOMAIN}`;
}
let flashTimer = null; // los mensajes se cierran solos a los 5 segundos
function flash(msg, cat = 'info') {
  const box = $('#alerts');
  if (!box) return;
  box.innerHTML = `<div class="alert alert-${cat} alert-dismissible fade show" role="alert">${esc(msg)}
    <button type="button" class="btn-close" data-bs-dismiss="alert"></button></div>`;
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { box.innerHTML = ''; flashTimer = null; }, 5000);
}
function go(hash) { location.hash = hash; }
function fbErrorMessage(e) {
  const map = {
    'auth/invalid-credential': 'Usuario o contraseña incorrectos.',
    'auth/user-not-found': 'Usuario o contraseña incorrectos.',
    'auth/wrong-password': 'Usuario o contraseña incorrectos.',
    'auth/email-already-in-use': 'Ese usuario ya existe.',
    'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
    'auth/invalid-email': 'Correo o usuario no válido.',
    'auth/requires-recent-login': 'Por seguridad, vuelve a iniciar sesión y repite el cambio.',
    'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.',
    'auth/network-request-failed': 'Sin conexión con Firebase. Revisa tu internet.'
  };
  return map[e?.code] || `${e?.code || 'Error'}: ${e?.message || e}`;
}

// ---------------- Capa de datos (espejo de sheets_db.py / firebase_db.py) ----------------
function allRecords(name) {
  const raw = data[name] || {};
  const arr = Object.values(raw).filter((r) => r && typeof r === 'object');
  return arr.map((r) => normalize(name, r));
}
function normalize(name, rec) {
  const out = {};
  for (const h of SCHEMAS[name]) out[h] = rec[h] === undefined || rec[h] === null ? '' : rec[h];
  // Campos extra propios de la versión B (no estaban en Sheets).
  if (name === 'users') { out.email = rec.email || ''; out.firebaseUid = rec.firebaseUid || ''; }
  return out;
}
function getById(name, id, idCol = 'id') {
  return allRecords(name).find((r) => String(r[idCol] ?? '').trim() === String(id).trim()) || null;
}
function nextId(name) {
  let max = 0;
  for (const r of allRecords(name)) { const n = parseInt(r.id, 10); if (!isNaN(n) && n > max) max = n; }
  return max + 1;
}
const collRef = (name) => ref(db, `ema/${name}`);
const keyFor = (name, rec) => (name === 'teacherStudent' ? `${rec.teacher_id}__${rec.student_id}` : String(rec.id));
async function appendRecord(name, rec) {
  const d = { ...rec };
  if (SCHEMAS[name].includes('id') && !d.id) d.id = nextId(name);
  await set(ref(db, `ema/${name}/${keyFor(name, d)}`), d);
  return d.id ?? keyFor(name, d);
}
async function updateRecord(name, id, patch, idCol = 'id') {
  const cur = getById(name, id, idCol);
  if (!cur) return false;
  const merged = { ...cur, ...patch, [idCol]: cur[idCol] };
  await set(ref(db, `ema/${name}/${keyFor(name, merged)}`), merged);
  return true;
}
async function deleteRecord(name, id, idCol = 'id') {
  const cur = getById(name, id, idCol);
  if (!cur) return false;
  await remove(ref(db, `ema/${name}/${keyFor(name, cur)}`));
  return true;
}
async function deleteTeacherStudent(teacherId, studentId) {
  await remove(ref(db, `ema/teacherStudent/${teacherId}__${studentId}`));
}

// Helpers de dominio (iguales que en app.py)
const teacherByUser = (uid) => allRecords('teachers').find((t) => String(t.user_id) === String(uid)) || null;
const studentByUser = (uid) => allRecords('students').find((s) => String(s.user_id) === String(uid)) || null;
const teacherStudents = (tid) => {
  const ids = new Set(allRecords('teacherStudent').filter((r) => String(r.teacher_id) === String(tid)).map((r) => String(r.student_id)));
  return allRecords('students').filter((s) => ids.has(String(s.id)));
};
const studentTeachers = (sid) => {
  const ids = new Set(allRecords('teacherStudent').filter((r) => String(r.student_id) === String(sid)).map((r) => String(r.teacher_id)));
  return allRecords('teachers').filter((t) => ids.has(String(t.id)));
};
const subjectName = (sched) => {
  if (sched.student_id && String(sched.student_id).trim()) {
    const st = getById('students', sched.student_id);
    if (st) return st.full_name;
  }
  return sched.group_name || 'Grupo';
};
function groupTrialsByMonth(trials) {
  const groups = {};
  for (const t of trials) (groups[monthLabel(t.date || '')] ||= []).push(t);
  const ordered = Object.entries(groups).map(([label, items]) => {
    items.sort((a, b) => `${b.date || ''}${b.start_time || ''}`.localeCompare(`${a.date || ''}${a.start_time || ''}`));
    return { label, items, newest: items.reduce((m, i) => ((i.date || '') > m ? (i.date || '') : m), '') };
  });
  ordered.sort((a, b) => String(b.newest).localeCompare(String(a.newest)));
  return ordered.map(({ label, items }) => ({ label, items }));
}
const getPayment = (studentId, period) => allRecords('payments').find((p) => String(p.student_id) === String(studentId) && String(p.period) === String(period)) || null;

// ---------------- Inicialización de Firebase ----------------
function initFirebase() {
  if (!FIREBASE_CONFIG) { configured = false; return; }
  try {
    app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
    auth = getAuth(app);
    db = getDatabase(app);
    configured = true;
  } catch (e) {
    configured = false;
    console.error('Firebase init:', e);
    flash('No se pudo iniciar Firebase: ' + e.message, 'danger');
  }
}
// App secundaria: crear cuentas sin cerrar la sesión del director.
function creatorAuth() {
  const name = 'ema-creator';
  const cApp = getApps().find((a) => a.name === name) || initializeApp(FIREBASE_CONFIG, name);
  return getAuth(cApp);
}
async function createAuthAccountAsDirector(email, password) {
  const cAuth = creatorAuth();
  const cred = await createUserWithEmailAndPassword(cAuth, email, password);
  await signOut(cAuth);
  return cred.user;
}

// ---------------- Sesión y escucha en vivo ----------------
function startDataListener() {
  if (!db || dataLoaded) return;
  onValue(ref(db, 'ema'), (snap) => {
    data = snap.val() || {};
    dataLoaded = true;
    if (fbUser) refreshProfile();
    render();
  }, (err) => { if (fbUser) flash('No se pudo leer la base: ' + err.message, 'danger'); });
}
function refreshProfile() {
  profile = fbUser ? (allRecords('users').find((u) => u.firebaseUid === fbUser.uid) || null) : null;
}
function isDirector() { return profile && (profile.role === 'director' || profile.role === 'admin'); }

// ---------------- Router ----------------
const ROUTES = {
  '': 'directorOrMine', login: 'login', forgot: 'forgot', setup: 'setup', account: 'account',
  director: 'director', teachers: 'teachers', courses: 'courses', students: 'students', schedules: 'schedules',
  trials: 'trials', requests: 'requests', users: 'users',
  teacher: 'teacher', student: 'student'
};
function currentRoute() { return (location.hash || '#/').replace(/^#\/?/, '').split('?')[0] || ''; }
function render() {
  const banner = $('#configBanner');
  if (!configured) {
    banner.style.display = 'block';
    banner.innerHTML = `<strong>Configuración de Firebase pendiente.</strong> Esta es la versión alterna B sin conectar todavía: pega el objeto <code>firebaseConfig</code> del proyecto nuevo en <code>app.js</code> (constante <code>FIREBASE_CONFIG</code>) y sube <code>firebase-rules.json</code> a la consola. Sin eso, el inicio de sesión está deshabilitado y no se lee ni se escribe ningún dato.`;
  } else { banner.style.display = 'none'; }
  renderNav();
  const route = currentRoute();
  const view = ROUTES[route] ?? 'notFound';
  if (!configured) { $('#app').innerHTML = viewLogin(true); return; }
  if (!fbUser) {
    if (['login', 'forgot', 'setup'].includes(view)) { $('#app').innerHTML = VIEWS[view](); return; }
    $('#app').innerHTML = viewLogin(false); return;
  }
  if (!dataLoaded) { $('#app').innerHTML = `<div class="card p-4 text-center"><p class="mb-0 text-muted">Cargando datos de Firebase…</p></div>`; return; }
  if (!profile) {
    $('#app').innerHTML = `<div class="card p-4"><h3>Cuenta sin perfil</h3>
      <p class="text-muted">Tu cuenta de Firebase Auth existe, pero no tiene perfil en la base de EMA. Pide al director que cree tu perfil (maestro, alumno o administrador).</p>
      <p class="text-muted small mb-3">Sesión: ${esc(fbUser.email || '')}</p>
      <button class="btn btn-outline-primary" onclick="EMA.logout()">Cerrar sesión</button></div>`;
    return;
  }
  if (!strToBool(profile.is_active)) {
    $('#app').innerHTML = `<div class="card p-4"><h3>Cuenta inactiva</h3><p class="text-muted">Tu cuenta está desactivada. Contacta al director.</p>
      <button class="btn btn-outline-primary" onclick="EMA.logout()">Cerrar sesión</button></div>`;
    return;
  }
  if (view === 'directorOrMine') {
    if (isDirector()) { $('#app').innerHTML = viewDirector(); return; }
    if (profile.role === 'teacher') { $('#app').innerHTML = viewTeacher(); return; }
    $('#app').innerHTML = viewStudent(); return;
  }
  if (['director', 'teachers', 'students', 'schedules', 'trials', 'requests', 'users'].includes(view) && !isDirector()) {
    $('#app').innerHTML = `<div class="alert alert-danger">No tienes permisos para esta sección.</div>`;
    return;
  }
  if (view === 'teacher' && profile.role !== 'teacher') { $('#app').innerHTML = `<div class="alert alert-danger">Esta sección es solo para maestros.</div>`; return; }
  if (view === 'student' && profile.role !== 'student') { $('#app').innerHTML = `<div class="alert alert-danger">Esta sección es solo para alumnos.</div>`; return; }
  if (view === 'notFound') { $('#app').innerHTML = `<div class="alert alert-warning">Sección no encontrada.</div>`; return; }
  $('#app').innerHTML = VIEWS[view]();
}
function renderNav() {
  const links = $('#navLinks'), user = $('#navUser');
  if (!links) return;
  const item = (href, label) => `<li class="nav-item"><a class="nav-link" href="${href}">${label}</a></li>`;
  let html = '';
  if (fbUser && profile) {
    if (isDirector()) html = item('#/director', 'Dashboard') + item('#/teachers', 'Maestros') + item('#/courses', 'Cursos') + item('#/students', 'Alumnos') + item('#/schedules', 'Horarios') + item('#/trials', 'Clases muestra') + item('#/requests', 'Solicitudes') + item('#/users', 'Usuarios');
    else if (profile.role === 'teacher') html = item('#/teacher', 'Mi panel') + item('#/courses', 'Cursos');
    else if (profile.role === 'student') html = item('#/student', 'Mi panel') + item('#/courses', 'Cursos');
  }
  links.innerHTML = html;
  user.innerHTML = (fbUser && profile)
    ? item('#/account', 'Mi cuenta') + `<li class="nav-item"><span class="nav-link text-light">${esc(ROLE_LABELS[profile.role] || profile.role)}</span></li><li class="nav-item"><a class="nav-link" href="#" onclick="EMA.logout();return false;">Salir</a></li>`
    : '';
}
window.addEventListener('hashchange', render);
document.addEventListener('click', (e) => {
  if (e.target.closest('#navLinks a, #navUser a')) $('#mainNav').classList.remove('show');
});

// ---------------- Vistas: acceso ----------------
function viewLogin(configPending) {
  return `<div class="row justify-content-center"><div class="col-md-4"><div class="card p-4">
    <h3 class="text-center mb-3">Iniciar sesión</h3>
    <form onsubmit="return EMA.login(event)">
      <div class="mb-3"><label class="form-label">Usuario</label>
        <input type="text" name="username" class="form-control" required autofocus ${configPending ? 'disabled' : ''}></div>
      <div class="mb-3"><label class="form-label">Contraseña</label>
        <input type="password" name="password" class="form-control" required ${configPending ? 'disabled' : ''}></div>
      <button class="btn btn-primary w-100" type="submit" ${configPending ? 'disabled' : ''}>Entrar</button>
    </form>
    <p class="text-center mt-3 mb-0"><a href="#/forgot">¿Olvidaste tu contraseña?</a></p>
    <p class="text-center mt-2 mb-0 small"><a href="#/setup">Primera vez: crear cuenta de director</a></p>
    ${configPending ? '<p class="text-muted small mt-3 mb-0">El inicio de sesión se habilita al pegar la configuración de Firebase en app.js.</p>' : ''}
  </div></div></div>`;
}
function viewForgot() {
  return `<div class="row justify-content-center"><div class="col-md-5"><div class="card p-4">
    <h3 class="mb-3">Recuperar contraseña</h3>
    <p class="text-muted">Escribe tu usuario. Se enviará una solicitud al director para que autorice el restablecimiento.</p>
    <form onsubmit="return EMA.forgot(event)">
      <div class="mb-3"><label class="form-label">Usuario</label>
        <input type="text" name="username" class="form-control" required autofocus></div>
      <button class="btn btn-primary w-100" type="submit">Enviar solicitud</button>
    </form>
    <p class="mt-3 mb-0"><a href="#/login">Volver al inicio de sesión</a></p>
  </div></div></div>`;
}
function viewSetup() {
  return `<div class="row justify-content-center"><div class="col-md-5"><div class="card p-4">
    <h3 class="mb-3">Crear cuenta de director</h3>
    <p class="text-muted">Solo para la primera vez: crea la cuenta del director en el proyecto Firebase nuevo. Después de esto, <strong>deshabilita el registro (sign-up) en la consola de Firebase</strong> (Authentication &gt; Configuración) para que nadie más pueda crearse una cuenta; las cuentas nuevas las crea el director desde Usuarios / Maestros.</p>
    <form onsubmit="return EMA.setup(event)">
      <div class="mb-3"><label class="form-label">Correo del director (real, para recuperar contraseña)</label>
        <input type="email" name="email" class="form-control" required autofocus></div>
      <div class="mb-3"><label class="form-label">Usuario</label>
        <input type="text" name="username" class="form-control" value="director" required></div>
      <div class="mb-3"><label class="form-label">Contraseña (mín. 6)</label>
        <input type="password" name="password" class="form-control" minlength="6" required></div>
      <div class="mb-3"><label class="form-label">Repetir contraseña</label>
        <input type="password" name="confirm_password" class="form-control" minlength="6" required></div>
      <button class="btn btn-primary w-100" type="submit">Crear director</button>
    </form>
    <p class="mt-3 mb-0"><a href="#/login">Volver al inicio de sesión</a></p>
  </div></div></div>`;
}
function viewAccount() {
  return `<div class="row justify-content-center"><div class="col-md-5"><div class="card p-4">
    <h3 class="mb-3">Cambiar contraseña</h3>
    <p class="text-muted">Usuario: <strong>${esc(profile.username)}</strong></p>
    <form onsubmit="return EMA.changePassword(event)">
      <div class="mb-3"><label class="form-label">Contraseña actual</label>
        <input type="password" name="current_password" class="form-control" required></div>
      <div class="mb-3"><label class="form-label">Nueva contraseña</label>
        <input type="password" name="new_password" class="form-control" minlength="6" required></div>
      <div class="mb-3"><label class="form-label">Confirmar nueva contraseña</label>
        <input type="password" name="confirm_password" class="form-control" minlength="6" required></div>
      <button class="btn btn-primary w-100" type="submit">Guardar contraseña</button>
    </form>
  </div></div></div>`;
}

// ---------------- Acciones de acceso (globales) ----------------
async function doLogin(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    await signInWithEmailAndPassword(auth, authEmailFor(f.get('username')), f.get('password'));
    flash(`Bienvenido, ${f.get('username')}.`, 'success');
    go('#/');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
  return false;
}
async function doForgot(e) {
  e.preventDefault();
  const username = String(new FormData(e.target).get('username') || '').trim();
  try {
    const pending = allRecords('passwordRequests').some((r) => r.username === username && r.status === 'pending');
    if (!pending) {
      await appendRecord('passwordRequests', { user_id: '', username, status: 'pending', created_at: nowIso(), resolved_at: '' });
    }
    flash('Si el usuario existe, se envió una solicitud al director para restablecer la contraseña.', 'info');
    go('#/login');
  } catch (err) { flash('No se pudo enviar la solicitud: ' + fbErrorMessage(err), 'danger'); }
  return false;
}
async function doSetup(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const email = String(f.get('email') || '').trim();
  const username = String(f.get('username') || '').trim();
  const password = String(f.get('password') || '');
  const confirm = String(f.get('confirm_password') || '');
  if (password.length < 6) { flash('La contraseña debe tener al menos 6 caracteres.', 'danger'); return false; }
  if (password !== confirm) { flash('Las contraseñas no coinciden. Escríbelas igual en los dos campos.', 'danger'); return false; }
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const existing = (await get(ref(db, 'ema/users'))).val();
    const hasDirector = existing && Object.values(existing).some((u) => u && u.role === 'director');
    if (hasDirector) {
      await deleteUser(cred.user);
      await signOut(auth);
      flash('Ya existe un director en esta base. Pide al director que cree tu cuenta.', 'danger');
      go('#/login');
      return false;
    }
    await set(ref(db, 'ema/users/1'), {
      id: 1, username, email, password_hash: '', role: 'director', is_active: true,
      created_at: nowIso(), teacher_id: '', student_id: '', firebaseUid: cred.user.uid
    });
    flash('Cuenta de director creada. Ahora deshabilita el registro (sign-up) en la consola de Firebase.', 'success');
    go('#/');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
  return false;
}
async function doChangePassword(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const current = String(f.get('current_password') || '');
  const next = String(f.get('new_password') || '');
  const confirm = String(f.get('confirm_password') || '');
  if (next.length < 6) { flash('La nueva contraseña debe tener al menos 6 caracteres.', 'danger'); return false; }
  if (next !== confirm) { flash('Las contraseñas nuevas no coinciden.', 'danger'); return false; }
  try {
    const cred = EmailAuthProvider.credential(fbUser.email, current);
    await reauthenticateWithCredential(fbUser, cred);
    await updatePassword(fbUser, next);
    flash('Contraseña actualizada correctamente.', 'success');
    go('#/');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
  return false;
}
async function doLogout() {
  try { await signOut(auth); } catch { /* noop */ }
  fbUser = null; profile = null; dataLoaded = false; data = {};
  flash('Sesión cerrada.', 'info');
  go('#/login');
  render();
}

// ---------------- Vistas: director ----------------
function statusBadge(status) {
  if (status === 'paid' || status === 'confirmed' || status === 'approved') return '<span class="badge bg-success">' + ({ paid: 'Pagado', confirmed: 'Confirmada', approved: 'Aprobada' }[status]) + '</span>';
  if (status === 'declared') return '<span class="badge bg-warning">Declarado</span>';
  if (status === 'rejected') return '<span class="badge bg-secondary">Rechazada</span>';
  return '<span class="badge bg-danger">' + ({ pending: 'Pendiente' }[status] || esc(status)) + '</span>';
}
function viewDirector() {
  const teachers = allRecords('teachers'), students = allRecords('students'), schedules = allRecords('schedules');
  const rows = schedules.slice(0, 20).map((s) => {
    const t = getById('teachers', s.teacher_id);
    return `<tr><td>${esc(s.day_of_week)}</td><td>${esc(s.start_time)} - ${esc(s.end_time)}</td><td>${esc(t ? t.full_name : '-')}</td><td>${esc(subjectName(s))}</td><td>${esc(s.room || '-')}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="text-center text-muted">Sin horarios</td></tr>';
  const card = (label, n, href) => `<div class="col-md-4"><div class="card p-3 text-center"><h5>${label}</h5><p class="display-6">${n}</p><a href="${href}" class="btn btn-sm btn-outline-primary">Gestionar</a></div></div>`;
  return `<div class="hero-banner"><h1>EMA - Ekiwa Music Academy</h1><p class="text-muted mb-0">Panel del director</p></div>
  <h2 class="mb-3">Panel del director</h2>
  <div class="row g-3 mb-4">${card('Maestros', teachers.length, '#/teachers')}${card('Cursos', allRecords('cursos').length, '#/courses')}${card('Alumnos', students.length, '#/students')}${card('Horarios', schedules.length, '#/schedules')}</div>
  <h4>Próximos horarios</h4>
  <div class="table-responsive"><table class="table table-striped"><thead><tr><th>Día</th><th>Hora</th><th>Maestro</th><th>Alumno/Grupo</th><th>Sala</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function viewTeachers() {
  const teachers = allRecords('teachers');
  const rows = teachers.map((t) => {
    const u = getById('users', t.user_id);
    const nStudents = teacherStudents(t.id).length;
    const trials = allRecords('trialClasses').filter((x) => String(x.teacher_id) === String(t.id));
    const confirmed = trials.filter((x) => x.status === 'confirmed').length;
    return `<tr><td>${esc(t.full_name)}</td><td>${esc(u ? u.username : '-')}</td><td>${esc(t.specialty || '-')}</td><td>${modalityBadge(t)}</td><td>${esc(t.phone || '-')}</td><td>${nStudents}</td><td>${confirmed} / ${trials.length}</td>
      <td><button class="btn btn-sm btn-outline-primary me-1" onclick="EMA.editTeacher(${t.id})">Editar</button><button class="btn btn-sm btn-danger" onclick="EMA.deleteTeacher(${t.id})">Eliminar</button></td></tr>`;
  }).join('') || '<tr><td colspan="8" class="text-center text-muted">Sin maestros</td></tr>';
  const specialties = allRecords('specialties').sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const specOpts = specialties.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('');
  const specSelect = specialties.length
    ? `<select name="specialty" class="form-select" required><option value="">Especialidad (etiqueta)</option>${specOpts}</select>`
    : `<select name="specialty" class="form-select" required><option value="">Crea primero una etiqueta abajo</option></select>`;
  const specTags = specialties.map((s) => `<span class="badge bg-secondary me-1 mb-1">${esc(s.name)} <a href="#" class="text-white text-decoration-none" onclick="EMA.deleteSpecialty(${s.id});return false;" title="Eliminar etiqueta">&times;</a></span>`).join('') || '<span class="text-muted small">Sin etiquetas todavía.</span>';
  // Logros por etiqueta: el director/admin los crea aquí dentro; el maestro los palomea por alumno en su perfil.
  const logrosBlocks = specialties.map((s) => {
    const items = logrosOf(s.name);
    return `<div class="mt-2"><strong>${esc(s.name)}</strong> — logros por palomear:
      <ul class="list-group mt-1 mb-1">${items.map((l) => `<li class="list-group-item d-flex justify-content-between align-items-center py-1">${esc(l.title)}<a href="#" class="text-danger text-decoration-none" onclick="EMA.deleteLogro(${l.id});return false;" title="Eliminar logro">&times;</a></li>`).join('') || '<li class="list-group-item text-muted py-1">Sin logros todavía.</li>'}</ul>
      <form class="row g-2" onsubmit="return EMA.createLogro(event)"><input type="hidden" name="specialty" value="${esc(s.name)}"><div class="col-md-6"><input name="title" class="form-control" placeholder="Nuevo logro, ej. Tocar el paradiddle" required></div><div class="col-md-2"><button class="btn btn-outline-primary w-100" type="submit">Agregar logro</button></div></form></div>`;
  }).join('');
  // Tarjeta de edición de un maestro ya creado (nombre, especialidad por etiqueta, modalidad, teléfono, correo). El usuario no se cambia: es su cuenta de acceso.
  const editing = editingTeacherId ? getById('teachers', editingTeacherId) : null;
  const editSpecOpts = !editing ? '' : (specialties.length
    ? specialties.map((s) => `<option value="${esc(s.name)}"${s.name === editing.specialty ? ' selected' : ''}>${esc(s.name)}</option>`).join('')
    : `<option value="${esc(editing.specialty || '')}" selected>${esc(editing.specialty || 'Sin especialidad')}</option>`);
  const editMod = editing ? modalityOf(editing) : 'presencial';
  const editCard = editing ? `<div class="card p-3 mb-4 border-primary"><h5>Editar maestro: ${esc(editing.full_name)}</h5>
    <form class="row g-2" onsubmit="return EMA.updateTeacher(event)">
      <input type="hidden" name="id" value="${editing.id}">
      <div class="col-md-3"><input name="full_name" class="form-control" placeholder="Nombre completo" value="${esc(editing.full_name)}" required></div>
      <div class="col-md-2"><input class="form-control" value="${esc((getById('users', editing.user_id) || {}).username || '-')}" disabled><div class="text-muted small">El usuario no se cambia.</div></div>
      <div class="col-md-2"><select name="specialty" class="form-select" required>${editSpecOpts}</select></div>
      <div class="col-md-2"><select name="modality" class="form-select" required><option value="presencial"${editMod === 'presencial' ? ' selected' : ''}>Presencial</option><option value="en_linea"${editMod === 'en_linea' ? ' selected' : ''}>En línea</option><option value="ambos"${editMod === 'ambos' ? ' selected' : ''}>Ambos</option></select></div>
      <div class="col-md-2"><input name="phone" class="form-control" placeholder="Teléfono" value="${esc(editing.phone || '')}"></div>
      <div class="col-md-2"><input name="email" type="email" class="form-control" placeholder="Correo" value="${esc(editing.email || '')}"></div>
      <div class="col-md-2"><button class="btn btn-primary w-100" type="submit">Guardar cambios</button></div>
      <div class="col-md-2"><button class="btn btn-outline-secondary w-100" type="button" onclick="EMA.cancelEditTeacher()">Cancelar</button></div>
    </form></div>` : '';
  return `<h2 class="mb-3">Maestros</h2>
  <div class="card p-3 mb-4"><h5>Especialidades (etiquetas)</h5>
    <p class="text-muted small mb-2">Solo el director o el administrador crean las etiquetas. Al crear un maestro se elige una de aquí, no se escribe a mano.</p>
    <div class="mb-2">${specTags}</div>
    <form class="row g-2" onsubmit="return EMA.createSpecialty(event)">
      <div class="col-md-4"><input name="name" class="form-control" placeholder="Nueva etiqueta, ej. Batería" required></div>
      <div class="col-md-2"><button class="btn btn-outline-primary w-100" type="submit">Crear etiqueta</button></div>
      ${!specialties.length ? `<div class="col-md-4"><button class="btn btn-outline-secondary w-100" type="button" onclick="EMA.seedSpecialties()">Crear etiquetas desde los maestros actuales</button></div>` : ''}
    </form>
    <h6 class="mt-3">Logros por etiqueta</h6>
    <p class="text-muted small mb-2">Los logros se crean dentro de cada etiqueta y el maestro los palomea por alumno. Si un alumno cambia de maestro o de instrumento, sus logros palomeados se quedan guardados.</p>
    ${logrosBlocks}</div>
  <div class="card p-3 mb-4"><h5>Nuevo maestro</h5>
    <form class="row g-2" onsubmit="return EMA.createTeacher(event)">
      <div class="col-md-3"><input name="full_name" class="form-control" placeholder="Nombre completo" required></div>
      <div class="col-md-2"><input name="username" class="form-control" placeholder="Usuario" required></div>
      <div class="col-md-2"><input name="password" type="password" class="form-control" placeholder="Contraseña" minlength="6" required></div>
      <div class="col-md-2"><input name="confirm_password" type="password" class="form-control" placeholder="Repetir contraseña" minlength="6" required></div>
      <div class="col-md-2">${specSelect}</div>
      <div class="col-md-2"><select name="modality" class="form-select" required><option value="presencial" selected>Presencial</option><option value="en_linea">En línea</option><option value="ambos">Ambos</option></select></div>
      <div class="col-md-2"><input name="phone" class="form-control" placeholder="Teléfono"></div>
      <div class="col-md-1"><button class="btn btn-primary w-100" type="submit">Crear</button></div>
      <div class="col-12"><input name="email" type="email" class="form-control" placeholder="Correo real (opcional — sin él, la recuperación de contraseña por correo no funcionará)"></div>
    </form></div>
  ${editCard}
  <div class="table-responsive"><table class="table table-striped"><thead><tr><th>Nombre</th><th>Usuario</th><th>Especialidad</th><th>Modalidad</th><th>Teléfono</th><th>Alumnos</th><th>Clases muestra</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="text-muted small">Al eliminar un maestro se borran sus registros en la base; su cuenta de Firebase Auth debe eliminarse además en la consola de Firebase (Authentication), porque desde el navegador no se puede borrar la cuenta de otro usuario.</p>`;
}
// ---------------- Vista: cursos en línea ----------------
// Video por capítulo: enlace de Google Drive. El archivo debe estar compartido
// con enlace ("Cualquier persona con el enlace puede ver") y con la descarga
// ACTIVADA en Drive: el reproductor propio EMA reproduce el video directo
// (driveStreamUrl) sin mostrar el enlace y sin botón de descarga. Si el directo
// falla, el reproductor cambia solo al incrustado de Drive (/preview) como
// respaldo. No es un DRM: una grabación de pantalla siempre es posible.
function driveFileIdFromUrl(url) {
  const m = String(url || '').match(/(?:\/d\/|id=)([a-zA-Z0-9_-]{10,})/);
  return m ? m[1] : '';
}
const drivePreviewUrl = (id) => `https://drive.google.com/file/d/${id}/preview`;
const driveStreamUrl = (id) => `https://drive.google.com/uc?export=download&id=${id}`;
const onlineTeachers = () => allRecords('teachers').filter((t) => ['en_linea', 'ambos'].includes(modalityOf(t)));
// Quién puede editar el contenido de un curso: el director/admin o el maestro asignado a ese curso.
function courseCanEdit(course) {
  if (!course) return false;
  if (isDirector()) return true;
  const myTeacher = profile && profile.role === 'teacher' ? teacherByUser(profile.id) : null;
  return !!(myTeacher && String(course.teacher_id) === String(myTeacher.id));
}

function viewCourses() {
  const courses = allRecords('cursos');
  const myTeacher = profile && profile.role === 'teacher' ? teacherByUser(profile.id) : null;
  const canCreate = isDirector();
  // El alumno solo ve los cursos que tiene asignados (contratados); sin asignación no entra.
  const myStudent = profile && profile.role === 'student' ? studentByUser(profile.id) : null;
  const visible = isDirector() ? courses : (myTeacher ? courses.filter((c) => String(c.teacher_id) === String(myTeacher.id)) : (myStudent ? courses.filter((c) => allRecords('inscripciones').some((i) => String(i.student_id) === String(myStudent.id) && String(i.curso_id) === String(c.id))) : []));
  const noCoursesHint = profile && profile.role === 'student' && !visible.length ? '<div class="alert alert-info">Aún no tienes cursos asignados. Cuando contrates un curso, el director te lo asigna en Alumnos y aparecerá aquí.</div>' : '';
  const specialties = allRecords('specialties').sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const teachers = onlineTeachers();
  const specOpts = specialties.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('');
  const teacherOpts = teachers.map((t) => `<option value="${t.id}">${esc(t.full_name)} — ${MODALITY_LABELS[modalityOf(t)]}</option>`).join('');
  const createCard = canCreate ? `<div class="card p-3 mb-4"><h5>Nuevo curso</h5>
    <p class="text-muted small mb-2">El curso es en línea: solo se puede asignar un maestro con modalidad En línea o Ambos. La especialidad se elige de las etiquetas.</p>
    <form class="row g-2" onsubmit="return EMA.createCourse(event)">
      <div class="col-md-4"><input name="title" class="form-control" placeholder="Título del curso, ej. Batería desde cero" required></div>
      <div class="col-md-3"><select name="specialty" class="form-select" required><option value="">Especialidad (etiqueta)</option>${specOpts}</select></div>
      <div class="col-md-3"><select name="teacher_id" class="form-select" required><option value="">Maestro (en línea o ambos)</option>${teacherOpts}</select></div>
      <div class="col-12"><input name="description" class="form-control" placeholder="Descripción corta (opcional)"></div>
      <div class="col-md-2"><button class="btn btn-primary w-100" type="submit">Crear curso</button></div>
    </form>
    ${!teachers.length ? '<div class="alert alert-warning mt-2 mb-0">No hay maestros con modalidad En línea o Ambos. Cambia la modalidad de un maestro en Maestros para poder asignarlo.</div>' : ''}
    ${!specialties.length ? '<div class="alert alert-warning mt-2 mb-0">No hay etiquetas de especialidad todavía. Créalas en Maestros.</div>' : ''}
  </div>` : '';
  // Editar un curso ya creado (título, especialidad por etiqueta, maestro en línea/ambos, descripción). Solo director/admin.
  const editingCourse = editingCourseId ? getById('cursos', editingCourseId) : null;
  const editCourseCard = editingCourse ? `<div class="card p-3 mb-4 border-primary"><h5>Editar curso: ${esc(editingCourse.title)}</h5>
    <form class="row g-2" onsubmit="return EMA.updateCourse(event)">
      <input type="hidden" name="id" value="${editingCourse.id}">
      <div class="col-md-4"><input name="title" class="form-control" placeholder="Título del curso" value="${esc(editingCourse.title)}" required></div>
      <div class="col-md-3"><select name="specialty" class="form-select" required>${specialties.map((s) => `<option value="${esc(s.name)}"${s.name === editingCourse.specialty ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
      <div class="col-md-3"><select name="teacher_id" class="form-select" required>${teachers.map((t) => `<option value="${t.id}"${String(t.id) === String(editingCourse.teacher_id) ? ' selected' : ''}>${esc(t.full_name)} — ${MODALITY_LABELS[modalityOf(t)]}</option>`).join('')}</select></div>
      <div class="col-12"><input name="description" class="form-control" placeholder="Descripción corta (opcional)" value="${esc(editingCourse.description || '')}"></div>
      <div class="col-md-2"><button class="btn btn-primary w-100" type="submit">Guardar cambios</button></div>
      <div class="col-md-2"><button class="btn btn-outline-secondary w-100" type="button" onclick="EMA.cancelEditCourse()">Cancelar</button></div>
    </form></div>` : '';
  const list = visible.map((c) => {
    const t = getById('teachers', c.teacher_id);
    const nMod = allRecords('modulos').filter((m) => String(m.curso_id) === String(c.id)).length;
    const nChap = allRecords('capitulos').filter((x) => String(x.curso_id) === String(c.id)).length;
    return `<tr><td>${esc(c.title)}</td><td>${esc(c.specialty || '-')}</td><td>${esc(t ? t.full_name : '-')} ${t ? modalityBadge(t) : ''}</td><td>${nMod} módulos · ${nChap} capítulos</td>
      <td><button class="btn btn-sm btn-outline-primary me-1" onclick="EMA.selectCourse(${c.id})">Ver</button>${canCreate ? `<button class="btn btn-sm btn-outline-primary me-1" onclick="EMA.editCourse(${c.id})">Editar</button><button class="btn btn-sm btn-danger" onclick="EMA.deleteCourse(${c.id})">Eliminar</button>` : ''}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="text-center text-muted">Sin cursos todavía.</td></tr>';
  const detail = selectedCourseId ? courseDetail(getById('cursos', selectedCourseId)) : '';
  return `<h2 class="mb-3">Cursos en línea</h2>${noCoursesHint}${editCourseCard || createCard}
  <div class="table-responsive mb-4"><table class="table table-striped"><thead><tr><th>Curso</th><th>Especialidad</th><th>Maestro</th><th>Contenido</th><th></th></tr></thead><tbody>${list}</tbody></table></div>
  ${detail}`;
}

// --- Reproductor de video (v20, Tony) ---
// Desde v20 el reproductor es el de Drive con barra propia (título + logo de EMA): el reproductor
// propio con <video> directo falló incluso con MP4, así que quedó sin uso (customPlayerHtml y las
// funciones video* siguen en el archivo por si se retoman, pero ningún camino las llama).
// El video se reproduce en el iframe de Drive; la barra tapa su título y su botón de abrir en Drive.
// El logo es Logo.png, el mismo del encabezado de la página; va sobre fondo blanco porque sus letras
// negras no se leerían sobre la barra oscura.
function fmtTime(s) {
  if (!isFinite(s) || s == null) return '0:00';
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}
function customPlayerHtml(ch) {
  return `<div class="card p-3 mb-4"><div id="emaPlayerWrap" style="position:relative; border-radius:12px; overflow:hidden; box-shadow:0 4px 18px rgba(0,0,0,.25); background:#000;">
    <video id="emaVideo" src="${driveStreamUrl(ch.drive_file_id)}" style="width:100%; display:block; background:#000;" preload="metadata" playsinline controlslist="nodownload" disablepictureinpicture oncontextmenu="return false" onclick="EMA.videoToggle()" ontimeupdate="EMA.videoTime(this)" onloadedmetadata="EMA.videoMeta(this)" onended="EMA.videoEnded(this)" onerror="EMA.videoError(this)"></video>
    <div style="position:absolute; top:0; left:0; right:0; height:58px; z-index:5; background:linear-gradient(to bottom, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.5) 60%, rgba(0,0,0,0) 100%); display:flex; align-items:flex-start; padding:10px 14px; pointer-events:none;">
      <span style="color:#fff; font-weight:600; font-size:15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(ch.title)}</span>
      <span style="margin-left:auto; background:#fff; border-radius:8px; padding:3px 8px; display:flex; align-items:center; flex:0 0 auto;"><img src="Logo.png" alt="EMA - Ekiwa Music Academy" style="height:30px; width:auto; display:block;"></span>
    </div>
    <div style="position:absolute; bottom:0; left:0; right:0; z-index:5; background:linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0) 100%); display:flex; align-items:center; gap:8px; padding:26px 12px 8px;">
      <button id="emaPlayBtn" type="button" onclick="EMA.videoToggle()" style="background:none; border:none; color:#fff; font-size:18px; line-height:1; padding:2px 4px;">▶</button>
      <span id="emaTime" style="color:#fff; font-size:12px; white-space:nowrap;">0:00 / 0:00</span>
      <input id="emaSeek" type="range" min="0" max="100" value="0" step="0.1" style="flex:1; accent-color:#fff;" oninput="EMA.videoSeek(this)">
      <input id="emaVol" type="range" min="0" max="1" value="1" step="0.05" style="width:70px; accent-color:#fff;" oninput="EMA.videoVol(this)">
      <button type="button" onclick="EMA.videoFull()" style="background:none; border:none; color:#fff; font-size:16px; line-height:1; padding:2px 4px;">⛶</button>
    </div></div></div>`;
}
// Respaldo con el reproductor de Drive (v18): el contenedor NO lleva overflow:hidden con border-radius,
// porque así Chrome pinta el iframe por encima de la barra y se pierden el título y EMA (pasó en v17;
// en v15 el cuadro sí se veía porque el contenedor no tenía recorte). El radio y el recorte van en el
// ratio del iframe, y la barra lleva z-index alto con sus esquinas superiores redondeadas.
function drivePlayerHtml(ch) {
  return `<div class="card p-3 mb-4"><div style="position:relative; border-radius:12px; box-shadow:0 4px 18px rgba(0,0,0,.25);"><div class="ratio ratio-16x9" style="border-radius:12px; overflow:hidden;"><iframe src="${drivePreviewUrl(ch.drive_file_id)}" allow="autoplay; fullscreen" allowfullscreen></iframe></div>
    <div style="position:absolute; top:0; left:0; right:0; height:58px; z-index:999; border-radius:12px 12px 0 0; background:linear-gradient(to bottom, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.5) 60%, rgba(0,0,0,0) 100%); display:flex; align-items:flex-start; padding:10px 14px;">
      <span style="color:#fff; font-weight:600; font-size:15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(ch.title)}</span>
      <span style="margin-left:auto; background:#fff; border-radius:8px; padding:3px 8px; display:flex; align-items:center; flex:0 0 auto;"><img src="Logo.png" alt="EMA - Ekiwa Music Academy" style="height:30px; width:auto; display:block;"></span>
    </div></div></div>`;
}
// Si el video directo no carga por red (descarga desactivada en Drive o revisión de virus de Google),
// se queda el marco EMA con el motivo y un botón para verlo en Drive (v18). El error por formato se
// resuelve en videoError() pasando solo al reproductor de Drive (v19).
function videoErrorCardHtml(ch) {
  return `<div class="card p-3 mb-4"><div style="position:relative; border-radius:12px; background:#111; box-shadow:0 4px 18px rgba(0,0,0,.25); padding:56px 20px 32px; text-align:center;">
    <div style="position:absolute; top:0; left:0; right:0; height:48px; background:linear-gradient(to bottom, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.5) 60%, rgba(0,0,0,0) 100%); display:flex; align-items:flex-start; padding:10px 14px;">
      <span style="color:#fff; font-weight:600; font-size:15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(ch.title)}</span>
      <span style="margin-left:auto; background:#fff; border-radius:8px; padding:3px 8px; display:flex; align-items:center; flex:0 0 auto;"><img src="Logo.png" alt="EMA - Ekiwa Music Academy" style="height:30px; width:auto; display:block;"></span>
    </div>
    <div style="color:#fff; font-weight:600; font-size:16px;">No se pudo cargar el video directo</div>
    <p class="mb-3" style="color:rgba(255,255,255,.75); font-size:14px;">Activa la descarga en Drive para este archivo y vuelve a abrir el capítulo.</p>
    <button class="btn btn-light btn-sm" type="button" onclick="EMA.videoDriveFallback()">Ver en el reproductor de Drive</button>
  </div></div>`;
}
function videoEl() { return document.getElementById('emaVideo'); }
function videoToggle() {
  const v = videoEl(); if (!v) return;
  if (v.paused) v.play(); else v.pause();
  const b = document.getElementById('emaPlayBtn'); if (b) b.textContent = v.paused ? '▶' : '❚❚';
}
function videoTime(v) {
  const s = document.getElementById('emaSeek'), t = document.getElementById('emaTime');
  if (s && v.duration) s.value = (v.currentTime / v.duration) * 100;
  if (t) t.textContent = `${fmtTime(v.currentTime)} / ${fmtTime(v.duration)}`;
}
function videoMeta(v) { videoTime(v); }
function videoEnded() { const b = document.getElementById('emaPlayBtn'); if (b) b.textContent = '▶'; }
function videoSeek(el) { const v = videoEl(); if (v && v.duration) v.currentTime = v.duration * (Number(el.value) / 100); }
function videoVol(el) { const v = videoEl(); if (v) v.volume = Number(el.value); }
function videoFull() { const w = document.getElementById('emaPlayerWrap'); if (w && w.requestFullscreen) w.requestFullscreen(); }
function videoError(v) {
  const ch = selectedChapterId ? getById('capitulos', selectedChapterId) : null;
  const box = document.getElementById('emaPlayer');
  if (!ch || !box) return;
  // v.error.code: 2 = red (descarga desactivada o revisión de virus), 3 = no se pudo decodificar,
  // 4 = formato no soportado (p. ej. .mkv en el celular). Drive sí reproduce esos formatos, así que
  // en error de formato se pasa solo a su reproductor con la barra EMA; en error de red se avisa.
  const code = v && v.error ? v.error.code : 0;
  if (code === 3 || code === 4) { box.innerHTML = drivePlayerHtml(ch); return; }
  box.innerHTML = videoErrorCardHtml(ch);
}
function videoDriveFallback() {
  const ch = selectedChapterId ? getById('capitulos', selectedChapterId) : null;
  const box = document.getElementById('emaPlayer');
  if (ch && box) box.innerHTML = drivePlayerHtml(ch);
}
// Capítulos vistos por el alumno (v17, Tony): el alumno marca en verde los capítulos que ya vio.
const vistoOf = (studentId, capituloId) => allRecords('vistos').find((v) => String(v.student_id) === String(studentId) && String(v.capitulo_id) === String(capituloId)) || null;
async function toggleVisto(capituloId) {
  const myStudent = profile && profile.role === 'student' ? studentByUser(profile.id) : null;
  if (!myStudent) { flash('Solo el alumno marca sus capítulos vistos.', 'danger'); return; }
  const cur = vistoOf(myStudent.id, capituloId);
  try {
    if (cur) await deleteRecord('vistos', cur.id);
    else await appendRecord('vistos', { id: `${myStudent.id}__${capituloId}`, student_id: Number(myStudent.id), capitulo_id: Number(capituloId), checked_by: profile ? profile.username : '', checked_at: nowIso() });
    render();
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
}

function courseDetail(course) {
  if (!course) { selectedCourseId = null; return ''; }
  const myTeacher = profile && profile.role === 'teacher' ? teacherByUser(profile.id) : null;
  const canEdit = isDirector() || (myTeacher && String(course.teacher_id) === String(myTeacher.id));
  const t = getById('teachers', course.teacher_id);
  const myStudent = profile && profile.role === 'student' ? studentByUser(profile.id) : null;
  const modules = allRecords('modulos').filter((m) => String(m.curso_id) === String(course.id));
  const chaptersOf = (mid) => allRecords('capitulos').filter((x) => String(x.modulo_id) === String(mid));
  const selected = selectedChapterId ? getById('capitulos', selectedChapterId) : null;
  // Reproductor propio EMA (v17): el video se reproduce directo desde Drive en un <video> con controles
  // propios; el enlace nunca se muestra. Si el directo falla por red se avisa con el motivo y un botón
// manual a Drive; si falla por formato (.mkv y similares) pasa solo al reproductor de Drive (v19).
  const player = selected ? `<div id="emaPlayer">${drivePlayerHtml(selected)}</div>${selected.description ? `<p class="text-muted">${esc(selected.description)}</p>` : ''}` : '';
  const moduleCards = modules.map((m) => {
    const chaps = chaptersOf(m.id);
    const chapRows = chaps.map((x) => {
      const seen = myStudent ? vistoOf(myStudent.id, x.id) : null;
      return `<li class="list-group-item d-flex justify-content-between align-items-center${seen ? ' list-group-item-success' : ''}"><span>${esc(x.title)}${x.description ? `<br><small class="text-muted">${esc(x.description)}</small>` : ''}${seen ? ` <span class="badge bg-success ms-1">Visto</span>` : ''}</span>
      <span>${myStudent ? `<button class="btn btn-sm ${seen ? 'btn-success' : 'btn-outline-success'} me-1" onclick="EMA.toggleVisto(${x.id})">${seen ? '✓ Visto' : 'Marcar visto'}</button>` : ''}<button class="btn btn-sm btn-outline-primary me-1" onclick="EMA.selectChapter(${x.id})">Ver</button>${canEdit ? `<button class="btn btn-sm btn-outline-primary me-1" onclick="EMA.editChapter(${x.id})">Editar</button><button class="btn btn-sm btn-danger" onclick="EMA.deleteChapter(${x.id})">Eliminar</button>` : ''}</span></li>`;
    }).join('') || '<li class="list-group-item text-muted">Sin capítulos todavía.</li>';
    const chapForm = canEdit ? `<form class="row g-2 mt-2" onsubmit="return EMA.createChapter(event)">
      <input type="hidden" name="modulo_id" value="${m.id}"><input type="hidden" name="curso_id" value="${course.id}">
      <div class="col-md-3"><input name="title" class="form-control" placeholder="Título del capítulo" required></div>
      <div class="col-md-4"><input name="drive_url" class="form-control" placeholder="Enlace de Google Drive del video" required></div>
      <div class="col-md-3"><input name="description" class="form-control" placeholder="Descripción (opcional)"></div>
      <div class="col-md-2"><button class="btn btn-outline-primary w-100" type="submit">Agregar capítulo</button></div>
    </form>` : '';
    // Editar un capítulo ya creado (título y enlace de Drive del video).
    const editingChap = editingChapterId ? getById('capitulos', editingChapterId) : null;
    const chapEditForm = (canEdit && editingChap && String(editingChap.modulo_id) === String(m.id)) ? `<form class="row g-2 mt-2 border rounded p-2" onsubmit="return EMA.updateChapter(event)">
      <input type="hidden" name="id" value="${editingChap.id}">
      <div class="col-md-3"><input name="title" class="form-control" placeholder="Título del capítulo" value="${esc(editingChap.title)}" required></div>
      <div class="col-md-4"><input name="drive_url" class="form-control" placeholder="Enlace de Google Drive del video" value="${esc(editingChap.drive_url || '')}" required></div>
      <div class="col-md-3"><input name="description" class="form-control" placeholder="Descripción (opcional)" value="${esc(editingChap.description || '')}"></div>
      <div class="col-md-1"><button class="btn btn-primary w-100" type="submit">Guardar</button></div>
      <div class="col-md-1"><button class="btn btn-outline-secondary w-100" type="button" onclick="EMA.cancelEditChapter()">Cancelar</button></div>
    </form>` : '';
    // Editar el título y la descripción de un módulo ya creado.
    const modHead = (canEdit && editingModuleId === m.id)
      ? `<form class="row g-2 align-items-center" onsubmit="return EMA.updateModule(event)"><input type="hidden" name="id" value="${m.id}">
          <div class="col-md-4"><input name="title" class="form-control" placeholder="Título del módulo" value="${esc(m.title)}" required></div>
          <div class="col-md-4"><input name="description" class="form-control" placeholder="Descripción (opcional)" value="${esc(m.description || '')}"></div>
          <div class="col-md-2"><button class="btn btn-primary w-100" type="submit">Guardar</button></div>
          <div class="col-md-2"><button class="btn btn-outline-secondary w-100" type="button" onclick="EMA.cancelEditModule()">Cancelar</button></div></form>`
      : `<div class="d-flex justify-content-between align-items-center"><div><h5 class="mb-0">Módulo: ${esc(m.title)}</h5>${m.description ? `<p class="text-muted small mb-0">${esc(m.description)}</p>` : ''}</div>${canEdit ? `<span><button class="btn btn-sm btn-outline-primary me-1" onclick="EMA.editModule(${m.id})">Editar</button><button class="btn btn-sm btn-danger" onclick="EMA.deleteModule(${m.id})">Eliminar módulo</button></span>` : ''}</div>`;
    return `<div class="card p-3 mb-3">${modHead}
      <ul class="list-group mt-2">${chapRows}</ul>${chapEditForm}${chapForm}</div>`;
  }).join('') || '<p class="text-muted">Sin módulos todavía.</p>';
  const moduleForm = canEdit ? `<div class="card p-3 mb-4"><h5>Nuevo módulo</h5>
    <form class="row g-2" onsubmit="return EMA.createModule(event)">
      <input type="hidden" name="curso_id" value="${course.id}">
      <div class="col-md-6"><input name="title" class="form-control" placeholder="Título del módulo, ej. Ritmos básicos" required></div>
      <div class="col-md-4"><input name="description" class="form-control" placeholder="Descripción (opcional)"></div>
      <div class="col-md-2"><button class="btn btn-primary w-100" type="submit">Crear módulo</button></div>
    </form></div>` : '';
  return `<div class="card p-3 mb-4 border-primary"><div class="d-flex justify-content-between align-items-start"><div><h4>${esc(course.title)}</h4>
    <p class="text-muted mb-1">${esc(course.specialty || '')} · Maestro: ${esc(t ? t.full_name : '-')} ${t ? modalityBadge(t) : ''}</p>
    <p class="mb-0">${esc(course.description || '')}</p></div>
    <button class="btn btn-outline-secondary btn-sm" onclick="EMA.selectCourse(null)">Cerrar</button></div></div>
  ${player}${moduleForm}${moduleCards}
  ${canEdit ? `<p class="text-muted small">Para subir un video: súbelo a Google Drive, compártelo con enlace y pega el enlace aquí como capítulo. Se reproduce en el reproductor de Drive con el logo de EMA.</p>` : ''}`;
}

function viewStudents() {
  const students = allRecords('students'), teachers = allRecords('teachers');
  const counts = { pending: 0, declared: 0, paid: 0 };
  const byStudent = {};
  for (const s of students) {
    const p = getPayment(s.id, payPeriod);
    const status = (p && p.status) || 'pending';
    counts[status in counts ? status : 'pending']++;
    byStudent[String(s.id)] = { payment: p, status: status in counts ? status : 'pending' };
  }
  const periods = [...new Set([currentPeriod(), ...allRecords('payments').map((p) => p.period).filter(Boolean)])].sort().reverse();
  const rows = students.map((s) => {
    const pay = byStudent[String(s.id)];
    const teacherBadges = studentTeachers(s.id).map((t) => `<span class="badge bg-secondary">${esc(t.full_name)}</span>
      <button class="btn btn-sm btn-link text-danger p-0" title="Quitar" onclick="EMA.unassign(${t.id}, ${s.id})">×</button>`).join(' ') || '-';
    const markBtn = pay.status === 'paid'
      ? `<button class="btn btn-sm btn-outline-primary" onclick="EMA.markPayment(${s.id}, 'pending')">Marcar pendiente</button>`
      : `<button class="btn btn-sm btn-success" onclick="EMA.markPayment(${s.id}, 'paid')">Marcar pagado</button>`;
    const nCourses = allRecords('inscripciones').filter((i) => String(i.student_id) === String(s.id)).length;
    return `<tr><td><a href="#" onclick="EMA.openStudentProfile(${s.id});return false;">${esc(s.full_name)}</a></td><td>${esc(s.parent_name || '-')}</td><td>${esc(s.parent_phone || s.phone || '-')}</td><td>${teacherBadges}</td>
      <td>${statusBadge(pay.status)}</td>
      <td class="d-flex flex-wrap gap-1">${markBtn}<button class="btn btn-sm btn-outline-primary" onclick="EMA.assignCourses(${s.id})">Cursos (${nCourses})</button><button class="btn btn-sm btn-danger" onclick="EMA.deleteStudent(${s.id})">Eliminar</button></td></tr>`;
  }).join('') || '<tr><td colspan="6" class="text-center text-muted">Sin alumnos</td></tr>';
  const tOpts = teachers.map((t) => `<option value="${t.id}">${esc(t.full_name)}</option>`).join('');
  const sOpts = students.map((s) => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('');
  const dayOpts = DAYS.map((d) => `<option value="${d}">${d}</option>`).join('');
  // Perfil del alumno: sus datos, su cuenta, sus maestros, su pago del mes y sus cursos asignados.
  const profiling = profileStudentId ? getById('students', profileStudentId) : null;
  const profileCard = profiling ? (() => {
    const account = allRecords('users').find((u) => String(u.student_id) === String(profiling.id));
    const pay = byStudent[String(profiling.id)];
    const teacherBadges = studentTeachers(profiling.id).map((t) => `<span class="badge bg-secondary">${esc(t.full_name)}</span>`).join(' ') || '-';
    const assigned = allRecords('inscripciones').filter((i) => String(i.student_id) === String(profiling.id));
    const assignedIds = new Set(assigned.map((i) => String(i.curso_id)));
    const available = allRecords('cursos').filter((c) => !assignedIds.has(String(c.id)));
    const assignedRows = assigned.map((i) => {
      const c = getById('cursos', i.curso_id);
      return `<li class="list-group-item d-flex justify-content-between align-items-center"><span>${esc(c ? c.title : '(curso eliminado)')} <span class="text-muted small">${esc(c ? (c.specialty || '') : '')}</span></span><span><button class="btn btn-sm btn-outline-primary me-1" onclick="EMA.openCourse(${c ? c.id : 0})">Ver curso</button><button class="btn btn-sm btn-danger" onclick="EMA.unassignCourse(${i.id})">Quitar</button></span></li>`;
    }).join('') || '<li class="list-group-item text-muted">Sin cursos asignados todavía.</li>';
    const assignForm = !account
      ? `<form class="row g-2 mt-2" onsubmit="return EMA.createStudentAccess(event)">
          <input type="hidden" name="student_id" value="${profiling.id}">
          <div class="col-12"><span class="text-muted small">Este alumno no tiene cuenta todavía. Su usuario será su nombre (${esc(usernameFromName(profiling.full_name))}); ponle una contraseña para que pueda entrar a sus cursos:</span></div>
          <div class="col-md-3"><input name="password" type="password" class="form-control" placeholder="Contraseña (mín. 6)" minlength="6" required></div>
          <div class="col-md-3"><input name="confirm_password" type="password" class="form-control" placeholder="Repetir contraseña" minlength="6" required></div>
          <div class="col-md-2"><button class="btn btn-primary w-100" type="submit">Crear acceso</button></div>
        </form>`
      : (available.length ? `<form class="row g-2 mt-2" onsubmit="return EMA.assignCourse(event)">
          <input type="hidden" name="student_id" value="${profiling.id}">
          <div class="col-md-6"><select name="curso_id" class="form-select" required><option value="">Curso a asignar</option>${available.map((c) => `<option value="${c.id}">${esc(c.title)} — ${esc(c.specialty || '')}</option>`).join('')}</select></div>
          <div class="col-md-2"><button class="btn btn-success w-100" type="submit">Asignar curso</button></div>
        </form>` : '<p class="text-muted mt-2 mb-0">Ya tiene todos los cursos asignados, o no hay cursos creados.</p>');
    return `<div class="card p-3 mb-4 border-primary"><div class="d-flex justify-content-between align-items-start"><div><h4>${esc(profiling.full_name)}</h4>
      <p class="text-muted mb-1">${account ? `Cuenta: ${esc(account.username)} — ya puede entrar a sus cursos.` : 'Sin cuenta de acceso.'}</p>
      <p class="mb-1">Padre/Madre: ${esc(profiling.parent_name || '-')} · Tel.: ${esc(profiling.parent_phone || profiling.phone || '-')}</p>
      <p class="mb-1">Maestros: ${teacherBadges}</p>
      <p class="mb-0">Pago del mes (${esc(periodLabel(payPeriod))}): ${pay ? statusBadge(pay.status) : '-'}</p></div>
      <button class="btn btn-outline-secondary btn-sm" onclick="EMA.closeStudentProfile()">Cerrar</button></div>
      <h5 class="mt-3">Cursos asignados</h5>
      <ul class="list-group">${assignedRows}</ul>${assignForm}
      <h5 class="mt-3">Progreso</h5>${progressHtml(profiling.id, true)}
      <h5 class="mt-3">Diplomas y recitales</h5>${diplomasHtml(profiling.id, true)}</div>`;
  })() : '';
  return `<h2 class="mb-3">Alumnos</h2>
  ${profileCard}
  <div class="card p-3 mb-4"><h5>Nuevo alumno</h5>
    <form class="row g-2" onsubmit="return EMA.createStudent(event)">
      <div class="col-md-4"><input name="full_name" class="form-control" placeholder="Nombre completo" required></div>
      <div class="col-md-3"><input name="parent_name" class="form-control" placeholder="Padre/Madre"></div>
      <div class="col-md-3"><input name="parent_phone" class="form-control" placeholder="Tel. padre/madre"></div>
      <div class="col-md-3"><select name="teacher_id" class="form-select"><option value="">Maestro (opcional)</option>${tOpts}</select></div>
      <div class="col-md-3"><select name="day_of_week" class="form-select"><option value="">Día (opcional)</option>${dayOpts}</select></div>
      <div class="col-md-3"><input name="start_time" type="time" class="form-control"></div>
      <div class="col-md-3"><input name="end_time" type="time" class="form-control"></div>
      <div class="col-12"><label class="form-check-label"><input type="checkbox" name="create_access" class="form-check-input" onchange="document.getElementById('newStudentAccess').style.display = this.checked ? 'flex' : 'none'"> Crear acceso para este alumno</label>
        <span class="text-muted small">El usuario será el nombre del alumno (sin espacios ni acentos) y podrá entrar a sus cursos asignados.</span></div>
      <div class="col-12 row g-2" id="newStudentAccess" style="display:none">
        <div class="col-md-3"><input name="access_password" type="password" class="form-control" placeholder="Contraseña (mín. 6)" minlength="6"></div>
        <div class="col-md-3"><input name="access_confirm" type="password" class="form-control" placeholder="Repetir contraseña" minlength="6"></div>
      </div>
      <div class="col-12 col-md-3"><button class="btn btn-primary w-100" type="submit">Crear</button></div>
    </form></div>
  <h5>Asignar alumno a maestro</h5>
  <form class="row g-2 mb-4" onsubmit="return EMA.assignStudent(event)">
    <div class="col-md-5"><select name="teacher_id" class="form-select" required><option value="">Maestro</option>${tOpts}</select></div>
    <div class="col-md-5"><select name="student_id" class="form-select" required><option value="">Alumno</option>${sOpts}</select></div>
    <div class="col-md-2"><button class="btn btn-success w-100" type="submit">Asignar</button></div>
  </form>
  <h5 class="mt-4">Pagos del mes</h5>
  <div class="card p-3 mb-3">
    <form class="row g-2 align-items-end" onsubmit="return EMA.setPeriod(event)">
      <div class="col-12 col-md-4"><label class="form-label">Mes y año</label><input type="month" name="period" class="form-control" value="${payPeriod}"></div>
      <div class="col-12 col-md-3"><button class="btn btn-primary w-100" type="submit">Ver mes</button></div>
      <div class="col-12 col-md-5 d-flex flex-wrap gap-2 pb-1">
        <span class="badge bg-danger">Pendientes: ${counts.pending}</span>
        <span class="badge bg-warning">Declarados: ${counts.declared}</span>
        <span class="badge bg-success">Pagados: ${counts.paid}</span>
      </div>
    </form>
    <p class="text-muted small mb-0 mt-2">${periodLabel(payPeriod)}: al inicio de cada mes los alumnos aparecen en rojo (pendiente); pasa a amarillo cuando el alumno registra su pago y a verde cuando tú lo confirmas.</p>
  </div>
  <div class="table-responsive"><table class="table table-striped"><thead><tr><th>Alumno</th><th>Padre/Madre</th><th>Tel.</th><th>Maestros</th><th>Pago del mes</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function viewSchedules() {
  const schedules = allRecords('schedules'), teachers = allRecords('teachers'), students = allRecords('students');
  const rows = schedules.map((s) => {
    const t = getById('teachers', s.teacher_id);
    return `<tr><td>${esc(s.day_of_week)}</td><td>${esc(s.start_time)} - ${esc(s.end_time)}</td><td>${esc(t ? t.full_name : '-')}</td><td>${esc(subjectName(s))}</td><td>${esc(s.room || '-')}</td>
      <td><button class="btn btn-sm btn-danger" onclick="EMA.deleteSchedule(${s.id})">Eliminar</button></td></tr>`;
  }).join('') || '<tr><td colspan="6" class="text-center text-muted">Sin horarios</td></tr>';
  const tOpts = teachers.map((t) => `<option value="${t.id}">${esc(t.full_name)}</option>`).join('');
  const sOpts = students.map((s) => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('');
  const dayOpts = DAYS.map((d) => `<option value="${d}">${d}</option>`).join('');
  return `<h2 class="mb-3">Horarios</h2>
  <div class="card p-3 mb-4"><h5>Nuevo horario</h5>
    <form class="row g-2" onsubmit="return EMA.createSchedule(event)">
      <div class="col-md-3"><select name="teacher_id" class="form-select" required><option value="">Maestro</option>${tOpts}</select></div>
      <div class="col-md-3"><select name="student_id" class="form-select"><option value="">Alumno (o grupo)</option>${sOpts}</select></div>
      <div class="col-md-2"><input name="group_name" class="form-control" placeholder="Nombre grupo"></div>
      <div class="col-md-2"><select name="day_of_week" class="form-select" required><option value="">Día</option>${dayOpts}</select></div>
      <div class="col-md-1"><input name="start_time" type="time" class="form-control" required></div>
      <div class="col-md-1"><input name="end_time" type="time" class="form-control" required></div>
      <div class="col-md-2"><input name="room" class="form-control" placeholder="Sala"></div>
      <div class="col-md-2"><button class="btn btn-primary w-100" type="submit">Crear</button></div>
    </form></div>
  <div class="table-responsive"><table class="table table-striped"><thead><tr><th>Día</th><th>Hora</th><th>Maestro</th><th>Alumno/Grupo</th><th>Sala</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function viewTrials() {
  const trials = allRecords('trialClasses');
  trials.sort((a, b) => `${a.date || ''}${a.start_time || ''}`.localeCompare(`${b.date || ''}${b.start_time || ''}`));
  const groups = groupTrialsByMonth(trials);
  const body = groups.map(({ label, items }) => {
    const rows = items.map((t) => {
      const m = getById('teachers', t.teacher_id);
      const actions = t.status === 'pending'
        ? `<button class="btn btn-sm btn-success" onclick="EMA.confirmTrial(${t.id}, 'confirmed')">Confirmar</button>
           <button class="btn btn-sm btn-outline-primary" onclick="EMA.confirmTrial(${t.id}, 'rejected')">Rechazar</button>`
        : `<span class="text-muted small align-self-center">${esc(t.confirmed_by || '-')}</span>`;
      return `<tr><td>${esc(t.date)}</td><td>${esc(t.start_time)}</td><td>${esc(m ? m.full_name : '-')}</td><td>${statusBadge(t.status)}</td>
        <td class="d-flex flex-wrap gap-1">${actions}<button class="btn btn-sm btn-danger" onclick="EMA.deleteTrial(${t.id})">Eliminar</button></td></tr>`;
    }).join('');
    return `<h4 class="mt-4 d-flex align-items-center gap-2">${esc(label)} <span class="badge bg-secondary">${items.length}</span></h4>
      <div class="table-responsive"><table class="table table-striped"><thead><tr><th>Fecha</th><th>Hora de inicio</th><th>Maestro</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }).join('') || '<p class="text-muted">Sin clases muestra registradas.</p>';
  return `<h2 class="mb-3">Clases muestra</h2>
  <p class="text-muted">Confirma o rechaza las clases muestra registradas por los maestros. Los registros se agrupan por mes y año.</p>${body}`;
}
function viewRequests() {
  const reqs = [...allRecords('passwordRequests')].sort((a, b) => ((a.status !== 'pending') - (b.status !== 'pending')) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const rows = reqs.map((r) => {
    const actions = r.status === 'pending'
      ? `<button class="btn btn-sm btn-success" onclick="EMA.approveRequest(${r.id})">Aprobar</button>
         <button class="btn btn-sm btn-outline-primary" onclick="EMA.rejectRequest(${r.id})">Rechazar</button>`
      : `<span class="text-muted">${esc(r.resolved_at || '-')}</span>`;
    return `<tr><td>${esc(r.username)}</td><td>${statusBadge(r.status)}</td><td>${esc((r.created_at || '').slice(0, 19).replace('T', ' '))}</td><td>${actions}</td></tr>`;
  }).join('') || '<tr><td colspan="4" class="text-center text-muted">Sin solicitudes</td></tr>';
  return `<h2 class="mb-3">Solicitudes de contraseña</h2>
  <p class="text-muted">Autoriza o rechaza las solicitudes de restablecimiento. Al aprobar, se envía un correo de restablecimiento a la cuenta (solo si el usuario tiene un correo real registrado; las cuentas creadas solo con usuario usan <code>@ema.local</code> y no reciben correo — en ese caso crea una cuenta nueva con correo real).</p>
  <div class="table-responsive"><table class="table table-striped"><thead><tr><th>Usuario</th><th>Estado</th><th>Fecha</th><th>Acciones</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function viewUsers() {
  const users = [...allRecords('users')].sort((a, b) => ({ director: 0, admin: 1, teacher: 2, student: 3 }[a.role] ?? 9) - ({ director: 0, admin: 1, teacher: 2, student: 3 }[b.role] ?? 9) || String(a.username).localeCompare(String(b.username)));
  const rows = users.map((u) => {
    const badge = u.role === 'director' ? 'bg-danger' : u.role === 'admin' ? 'bg-warning' : 'bg-secondary';
    const del = (u.role === 'admin' || u.role === 'director' || u.role === 'teacher') && String(u.id) !== String(profile.id)
      ? `<button class="btn btn-sm btn-danger" onclick="EMA.deleteAdminUser(${u.id})">Eliminar</button>` : '<span class="text-muted">-</span>';
    return `<tr><td>${esc(u.username)}</td><td><span class="badge ${badge}">${esc(ROLE_LABELS[u.role] || u.role)}</span></td><td>${strToBool(u.is_active) ? 'Sí' : 'No'}</td><td>${esc((u.created_at || '').slice(0, 10))}</td><td>${del}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="text-center text-muted">Sin usuarios</td></tr>';
  return `<h2 class="mb-3">Usuarios administradores</h2>
  <p class="text-muted">Crea usuarios con nivel de administrador. El administrador tiene los mismos permisos que el director.</p>
  <div class="card p-3 mb-4"><h5>Nuevo usuario administrador</h5>
    <form class="row g-2" onsubmit="return EMA.createAdminUser(event)">
      <div class="col-md-4"><input name="username" class="form-control" placeholder="Usuario" required></div>
      <div class="col-md-4"><input name="password" type="password" class="form-control" placeholder="Contraseña (mín. 6)" minlength="6" required></div>
      <div class="col-md-4"><input name="confirm_password" type="password" class="form-control" placeholder="Repetir contraseña" minlength="6" required></div>
      <div class="col-md-2"><select name="role" class="form-select"><option value="admin">Administrador</option><option value="director">Director</option></select></div>
      <div class="col-md-2"><button class="btn btn-primary w-100" type="submit">Crear</button></div>
      <div class="col-12"><input name="email" type="email" class="form-control" placeholder="Correo real (opcional — sin él, la recuperación de contraseña por correo no funcionará)"></div>
    </form></div>
  <div class="table-responsive"><table class="table table-striped"><thead><tr><th>Usuario</th><th>Rol</th><th>Activo</th><th>Creado</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="text-muted small">Al eliminar un usuario se borra su registro en la base (y su ficha de maestro, si la tiene); su cuenta de Firebase Auth debe eliminarse además en la consola de Firebase (Authentication).</p>`;
}
// ---------------- Vistas: maestro y alumno ----------------
function viewTeacher() {
  const teacher = teacherByUser(profile.id);
  if (!teacher) return `<div class="alert alert-danger">Perfil de maestro no encontrado.</div>`;
  const scheds = allRecords('schedules').filter((s) => String(s.teacher_id) === String(teacher.id));
  const trials = allRecords('trialClasses').filter((t) => String(t.teacher_id) === String(teacher.id));
  trials.sort((a, b) => `${b.date || ''}${b.start_time || ''}`.localeCompare(`${a.date || ''}${a.start_time || ''}`));
  const confirmed = trials.filter((t) => t.status === 'confirmed').length;
  const pending = trials.filter((t) => t.status === 'pending').length;
  const studentsList = teacherStudents(teacher.id).map((s) => `<li class="list-group-item"><div class="d-flex justify-content-between"><strong>${esc(s.full_name)}</strong>${s.parent_name ? `<small class="text-muted">(${esc(s.parent_name)})</small>` : ''}</div>
    ${progressHtml(s.id, true, teacher.specialty)}
    <div class="mt-2"><strong>Diplomas y recitales</strong></div>${diplomasHtml(s.id, false)}</li>`).join('') || '<li class="list-group-item text-muted">Sin alumnos asignados</li>';
  const schedRows = scheds.map((s) => `<tr><td>${esc(s.day_of_week)}</td><td>${esc(s.start_time)} - ${esc(s.end_time)}</td><td>${esc(subjectName(s))}</td><td>${esc(s.room || '-')}</td></tr>`).join('') || '<tr><td colspan="4" class="text-center text-muted">Sin horarios</td></tr>';
  const groups = groupTrialsByMonth(trials);
  const groupsHtml = groups.map(({ label, items }) => {
    const rows = items.map((t) => `<tr><td>${esc(t.date)}</td><td>${esc(t.start_time)}</td><td>${statusBadge(t.status)}</td></tr>`).join('');
    return `<h5 class="mt-3 d-flex align-items-center gap-2">${esc(label)} <span class="badge bg-secondary">${items.length}</span></h5>
    <div class="table-responsive"><table class="table table-striped"><thead><tr><th>Fecha</th><th>Hora de inicio</th><th>Estado</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }).join('') || '<p class="text-muted">Sin clases muestra registradas.</p>';
  return `<h2 class="mb-3">Hola, ${esc(teacher.full_name)}</h2>
  <p class="text-muted">Especialidad: ${esc(teacher.specialty || '-')} · Modalidad: ${modalityBadge(teacher)}</p>
  <h4>Mis alumnos</h4><ul class="list-group mb-4">${studentsList}</ul>
  <h4>Mis horarios</h4>
  <div class="table-responsive"><table class="table table-striped"><thead><tr><th>Día</th><th>Hora</th><th>Alumno/Grupo</th><th>Sala</th></tr></thead><tbody>${schedRows}</tbody></table></div>
  <h4 class="mt-4">Clases muestra</h4>
  <div class="row g-2 mb-3">
    <div class="col-6 col-md-3"><div class="card p-3 text-center"><span class="display-6">${confirmed}</span><small class="text-muted">Confirmadas</small></div></div>
    <div class="col-6 col-md-3"><div class="card p-3 text-center"><span class="display-6">${pending}</span><small class="text-muted">Pendientes</small></div></div>
  </div>
  <div class="card p-3 mb-3"><h5>Registrar clase muestra</h5>
    <form class="row g-2 align-items-end" onsubmit="return EMA.createTrial(event)">
      <div class="col-6 col-md-3"><label class="form-label">Día</label><input name="date" type="date" class="form-control" required></div>
      <div class="col-6 col-md-3"><label class="form-label">Hora de inicio</label><input name="start_time" type="time" class="form-control" required></div>
      <div class="col-12 col-md-2"><button class="btn btn-primary w-100" type="submit">Registrar</button></div>
    </form></div>
  ${groupsHtml}`;
}
function viewStudent() {
  const student = studentByUser(profile.id);
  if (!student) return `<div class="alert alert-danger">Perfil de alumno no encontrado.</div>`;
  const period = currentPeriod();
  const payment = getPayment(student.id, period);
  const paymentStatus = (payment && payment.status) || 'pending';
  const history = allRecords('payments').filter((p) => String(p.student_id) === String(student.id));
  history.sort((a, b) => String(b.period || '').localeCompare(String(a.period || '')));
  const historyHtml = history.length ? `<h4>Historial de pagos</h4><div class="table-responsive mb-4"><table class="table table-striped">
    <thead><tr><th>Periodo</th><th>Estado</th><th>Declarado</th><th>Pagado</th></tr></thead><tbody>
    ${history.map((p) => `<tr><td>${esc(periodLabel(p.period))}</td><td>${statusBadge(p.status)}</td><td>${esc((p.declared_at || '').slice(0, 10) || '-')}</td><td>${esc((p.paid_at || '').slice(0, 10) || '-')}</td></tr>`).join('')}
    </tbody></table></div>` : '';
  const declare = paymentStatus === 'pending'
    ? `<button class="btn btn-success" onclick="EMA.declarePayment()">Registrar pago del mes</button>`
    : paymentStatus === 'declared' ? '<span class="text-muted small">Esperando confirmación del director</span>'
    : `<span class="text-muted small">Confirmado por: ${esc(payment.confirmed_by || '-')}</span>`;
  const teachersList = studentTeachers(student.id).map((t) => `<li class="list-group-item">${esc(t.full_name)} <small class="text-muted">(${esc(t.specialty || 'Maestro')} · ${esc(MODALITY_LABELS[modalityOf(t)])})</small></li>`).join('') || '<li class="list-group-item text-muted">Sin maestro asignado</li>';
  const scheds = allRecords('schedules').filter((s) => String(s.student_id) === String(student.id));
  const schedRows = scheds.map((s) => {
    const t = getById('teachers', s.teacher_id);
    return `<tr><td>${esc(s.day_of_week)}</td><td>${esc(s.start_time)} - ${esc(s.end_time)}</td><td>${esc(t ? t.full_name : '-')}</td><td>${esc(s.room || '-')}</td></tr>`;
  }).join('') || '<tr><td colspan="4" class="text-center text-muted">Sin horarios</td></tr>';
  return `<h2 class="mb-3">Hola, ${esc(student.full_name)}</h2>
  <h4>Mi pago del mes</h4>
  <div class="card p-3 mb-3"><div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
    <div><h5 class="mb-2">${esc(periodLabel(period))}</h5>${statusBadge(paymentStatus)}</div>
    <div class="text-end">${declare}</div>
  </div></div>
  ${historyHtml}
  <h4>Mis maestros</h4><ul class="list-group mb-4">${teachersList}</ul>
  <h4>Mi progreso</h4>${progressHtml(student.id, false)}
  <h4 class="mt-4">Mis diplomas y recitales</h4>${diplomasHtml(student.id, false)}
  <h4 class="mt-4">Mi horario</h4>
  <div class="table-responsive"><table class="table table-striped"><thead><tr><th>Día</th><th>Hora</th><th>Maestro</th><th>Sala</th></tr></thead><tbody>${schedRows}</tbody></table></div>`;
}

// ---------------- Acciones del director ----------------
async function createUserWithProfile({ username, password, role, email, teacherId = '', studentId = '' }) {
  const uname = String(username).trim();
  if (!uname || password.length < 6) throw new Error('Usuario y contraseña (mín. 6) son obligatorios.');
  if (allRecords('users').some((u) => u.username === uname)) throw new Error('El usuario ya existe.');
  const authEmail = email && String(email).trim() ? String(email).trim() : authEmailFor(uname);
  const cred = await createAuthAccountAsDirector(authEmail, password);
  const id = await appendRecord('users', {
    username: uname, email: authEmail, password_hash: '', role, is_active: true,
    created_at: nowIso(), teacher_id: teacherId, student_id: studentId, firebaseUid: cred.uid
  });
  return { id, uid: cred.uid };
}
async function doCreateTeacher(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const pw = String(f.get('password') || ''), pw2 = String(f.get('confirm_password') || '');
  if (pw.length < 6) { flash('La contraseña debe tener al menos 6 caracteres.', 'danger'); return false; }
  if (pw !== pw2) { flash('Las contraseñas no coinciden. Escríbelas igual en los dos campos.', 'danger'); return false; }
  const specName = String(f.get('specialty') || '').trim();
  if (!specName) { flash('Elige una especialidad de las etiquetas creadas arriba.', 'danger'); return false; }
  if (allRecords('specialties').length && !allRecords('specialties').some((s) => s.name === specName)) { flash('Esa especialidad no es una etiqueta creada por el director o el administrador.', 'danger'); return false; }
  try {
    const { id: uid } = await createUserWithProfile({ username: f.get('username'), password: f.get('password'), role: 'teacher', email: f.get('email') });
    await appendRecord('teachers', {
      user_id: uid, full_name: String(f.get('full_name')).trim(), phone: f.get('phone') || '',
      email: f.get('email') || '', specialty: specName, bio: '', modality: ['presencial', 'en_linea', 'ambos'].includes(f.get('modality')) ? f.get('modality') : 'presencial', created_at: nowIso()
    });
    flash('Maestro creado.', 'success');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
// Editar un maestro ya creado: solo se cambian nombre, especialidad (etiqueta), modalidad, teléfono y correo. El usuario y la contraseña no se tocan aquí.
function startEditTeacher(id) { editingTeacherId = id; render(); }
function cancelEditTeacher() { editingTeacherId = null; render(); }
async function doUpdateTeacher(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const id = Number(f.get('id'));
  const teacher = getById('teachers', id);
  if (!teacher) { flash('Maestro no encontrado.', 'danger'); return false; }
  const fullName = String(f.get('full_name') || '').trim();
  if (!fullName) { flash('El nombre completo es obligatorio.', 'danger'); return false; }
  const specName = String(f.get('specialty') || '').trim();
  if (!specName) { flash('Elige una especialidad de las etiquetas creadas.', 'danger'); return false; }
  if (allRecords('specialties').length && !allRecords('specialties').some((s) => s.name === specName)) { flash('Esa especialidad no es una etiqueta creada por el director o el administrador.', 'danger'); return false; }
  const modality = ['presencial', 'en_linea', 'ambos'].includes(f.get('modality')) ? f.get('modality') : 'presencial';
  try {
    editingTeacherId = null;
    await updateRecord('teachers', id, { full_name: fullName, phone: String(f.get('phone') || '').trim(), email: String(f.get('email') || '').trim(), specialty: specName, modality });
    flash('Maestro actualizado.', 'success');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doCreateSpecialty(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const name = String(f.get('name') || '').trim();
  if (!name) { flash('Escribe el nombre de la etiqueta.', 'danger'); return false; }
  if (allRecords('specialties').some((s) => String(s.name || '').toLowerCase() === name.toLowerCase())) { flash('Esa etiqueta ya existe.', 'danger'); return false; }
  try { await appendRecord('specialties', { name, created_by: profile ? profile.username : '', created_at: nowIso() }); flash(`Etiqueta "${name}" creada.`, 'success'); e.target.reset(); }
  catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doSeedSpecialties() {
  const names = [...new Set(allRecords('teachers').map((t) => String(t.specialty || '').trim()).filter(Boolean))];
  if (!names.length) { flash('No hay especialidades en los maestros actuales para convertir en etiquetas.', 'info'); return; }
  try { for (const name of names) { if (!allRecords('specialties').some((s) => String(s.name || '').toLowerCase() === name.toLowerCase())) await appendRecord('specialties', { name, created_by: profile ? profile.username : '', created_at: nowIso() }); } flash('Etiquetas creadas desde los maestros actuales: ' + names.join(', ') + '.', 'success'); }
  catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
}
async function doDeleteSpecialty(id) {
  if (!confirm('¿Eliminar esta etiqueta? Los maestros que la tengan conservan su especialidad como texto, pero ya no se podrá elegir al crear maestros nuevos.')) return;
  try { await deleteRecord('specialties', id); flash('Etiqueta eliminada.', 'info'); } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
}
// Logros dentro de la etiqueta (director/admin). El avance se guarda por alumno+logro, sin maestro.
async function doCreateLogro(e) {
  e.preventDefault();
  if (!isDirector()) { flash('Solo el director o el administrador crean logros.', 'danger'); return false; }
  const f = new FormData(e.target);
  const spec = String(f.get('specialty') || '').trim(), title = String(f.get('title') || '').trim();
  if (!spec || !title) { flash('Escribe el logro.', 'danger'); return false; }
  if (!allRecords('specialties').some((s) => s.name === spec)) { flash('Esa especialidad ya no existe como etiqueta.', 'danger'); return false; }
  if (logrosOf(spec).some((l) => String(l.title || '').toLowerCase() === title.toLowerCase())) { flash('Ese logro ya existe en esa etiqueta.', 'danger'); return false; }
  try { await appendRecord('logros', { specialty: spec, title, created_by: profile ? profile.username : '', created_at: nowIso() }); flash(`Logro "${title}" agregado a ${spec}.`, 'success'); e.target.reset(); }
  catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doDeleteLogro(id) {
  if (!isDirector()) { flash('Solo el director o el administrador eliminan logros.', 'danger'); return; }
  if (!confirm('¿Eliminar este logro? También se borran los palomeos que ya tenga en los alumnos.')) return;
  try {
    for (const a of allRecords('avances').filter((x) => String(x.logro_id) === String(id))) await deleteRecord('avances', a.id);
    await deleteRecord('logros', id);
    flash('Logro eliminado.', 'info');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
}
// Palomear o despalomear un logro de un alumno. El avance se guarda por alumno+logro, sin maestro: sobrevive si el alumno cambia de maestro o de instrumento.
async function toggleAvance(studentId, logroId, checked) {
  const logro = getById('logros', logroId);
  if (!logro) { flash('Logro no encontrado.', 'danger'); render(); return; }
  const myTeacher = profile && profile.role === 'teacher' ? teacherByUser(profile.id) : null;
  const allowed = isDirector() || (myTeacher && myTeacher.specialty === logro.specialty && teacherStudents(myTeacher.id).some((s) => String(s.id) === String(studentId)));
  if (!allowed) { flash('Solo el maestro de ese instrumento o el director pueden palomear este logro.', 'danger'); render(); return; }
  try {
    const cur = avanceOf(studentId, logroId);
    if (checked && !cur) await appendRecord('avances', { id: `${studentId}__${logroId}`, student_id: Number(studentId), logro_id: Number(logroId), checked_by: profile ? profile.username : '', checked_at: nowIso() });
    if (!checked && cur) await deleteRecord('avances', cur.id);
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  render();
}
// Diplomas y recitales: historial aparte de los logros, lo registra el director.
async function doCreateDiploma(e) {
  e.preventDefault();
  if (!isDirector()) { flash('Solo el director o el administrador registran diplomas.', 'danger'); return false; }
  const f = new FormData(e.target);
  const title = String(f.get('title') || '').trim();
  if (!title) { flash('Escribe el diploma.', 'danger'); return false; }
  try { await appendRecord('diplomas', { student_id: Number(f.get('student_id')), specialty: f.get('specialty') || '', title, date: f.get('date') || new Date().toISOString().slice(0, 10), created_by: profile ? profile.username : '', created_at: nowIso() }); flash('Diploma registrado.', 'success'); e.target.reset(); }
  catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doDeleteDiploma(id) {
  if (!isDirector()) return;
  if (!confirm('¿Eliminar este diploma del historial?')) return;
  try { await deleteRecord('diplomas', id); flash('Diploma eliminado.', 'info'); } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
}
async function doCreateRecital(e) {
  e.preventDefault();
  if (!isDirector()) { flash('Solo el director o el administrador registran recitales.', 'danger'); return false; }
  const f = new FormData(e.target);
  const name = String(f.get('name') || '').trim();
  if (!name) { flash('Escribe el recital.', 'danger'); return false; }
  try { await appendRecord('recitales', { student_id: Number(f.get('student_id')), name, date: f.get('date') || new Date().toISOString().slice(0, 10), created_by: profile ? profile.username : '', created_at: nowIso() }); flash('Recital registrado.', 'success'); e.target.reset(); }
  catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doDeleteRecital(id) {
  if (!isDirector()) return;
  if (!confirm('¿Eliminar este recital del historial?')) return;
  try { await deleteRecord('recitales', id); flash('Recital eliminado.', 'info'); } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
}
// Acciones de cursos en línea
async function doCreateCourse(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const title = String(f.get('title') || '').trim();
  const specName = String(f.get('specialty') || '').trim();
  const teacherId = Number(f.get('teacher_id'));
  const teacher = getById('teachers', teacherId);
  if (!title) { flash('Escribe el título del curso.', 'danger'); return false; }
  if (!specName || !allRecords('specialties').some((s) => s.name === specName)) { flash('Elige una especialidad de las etiquetas creadas.', 'danger'); return false; }
  if (!teacher) { flash('Elige un maestro.', 'danger'); return false; }
  if (!['en_linea', 'ambos'].includes(modalityOf(teacher))) { flash('Ese maestro es solo presencial. Solo se puede asignar un maestro en línea o ambos.', 'danger'); return false; }
  try {
    const id = await appendRecord('cursos', { title, specialty: specName, teacher_id: teacherId, description: String(f.get('description') || '').trim(), created_by: profile ? profile.username : '', created_at: nowIso() });
    selectedCourseId = id; selectedChapterId = null;
    flash('Curso creado. Ahora agrega módulos y capítulos.', 'success');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doDeleteCourse(id) {
  if (!confirm('¿Eliminar este curso con todos sus módulos y capítulos?')) return;
  try {
    for (const x of allRecords('capitulos').filter((c) => String(c.curso_id) === String(id))) await deleteRecord('capitulos', x.id);
    for (const m of allRecords('modulos').filter((m) => String(m.curso_id) === String(id))) await deleteRecord('modulos', m.id);
    await deleteRecord('cursos', id);
    if (selectedCourseId === id) { selectedCourseId = null; selectedChapterId = null; }
    if (editingCourseId === id) editingCourseId = null;
    flash('Curso eliminado.', 'info');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
}
function selectCourse(id) { selectedCourseId = id ? Number(id) : null; selectedChapterId = null; editingModuleId = null; editingChapterId = null; render(); }
function selectChapter(id) { selectedChapterId = id ? Number(id) : null; render(); }
// Editar curso, módulo y capítulo ya creados (vista Cursos).
function startEditCourse(id) { if (!isDirector()) { flash('Solo el director o el administrador editan cursos.', 'danger'); return; } editingCourseId = id; render(); }
function cancelEditCourse() { editingCourseId = null; render(); }
async function doUpdateCourse(e) {
  e.preventDefault();
  if (!isDirector()) { flash('Solo el director o el administrador editan cursos.', 'danger'); return false; }
  const f = new FormData(e.target);
  const id = Number(f.get('id'));
  const title = String(f.get('title') || '').trim();
  const specName = String(f.get('specialty') || '').trim();
  const teacherId = Number(f.get('teacher_id'));
  const teacher = getById('teachers', teacherId);
  if (!getById('cursos', id)) { flash('Curso no encontrado.', 'danger'); return false; }
  if (!title) { flash('Escribe el título del curso.', 'danger'); return false; }
  if (!specName || !allRecords('specialties').some((s) => s.name === specName)) { flash('Elige una especialidad de las etiquetas creadas.', 'danger'); return false; }
  if (!teacher) { flash('Elige un maestro.', 'danger'); return false; }
  if (!['en_linea', 'ambos'].includes(modalityOf(teacher))) { flash('Ese maestro es solo presencial. Solo se puede asignar un maestro en línea o ambos.', 'danger'); return false; }
  try {
    await updateRecord('cursos', id, { title, specialty: specName, teacher_id: teacherId, description: String(f.get('description') || '').trim() });
    editingCourseId = null;
    flash('Curso actualizado.', 'success');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
function startEditModule(id) {
  const m = getById('modulos', id);
  if (!m || !courseCanEdit(getById('cursos', m.curso_id))) { flash('No puedes editar este módulo.', 'danger'); return; }
  editingModuleId = id; render();
}
function cancelEditModule() { editingModuleId = null; render(); }
async function doUpdateModule(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const id = Number(f.get('id'));
  const title = String(f.get('title') || '').trim();
  const m = getById('modulos', id);
  if (!m || !courseCanEdit(getById('cursos', m.curso_id))) { flash('No puedes editar este módulo.', 'danger'); return false; }
  if (!title) { flash('Escribe el título del módulo.', 'danger'); return false; }
  try { await updateRecord('modulos', id, { title, description: String(f.get('description') || '').trim() }); editingModuleId = null; flash('Módulo actualizado.', 'success'); }
  catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
function startEditChapter(id) {
  const x = getById('capitulos', id);
  if (!x || !courseCanEdit(getById('cursos', x.curso_id))) { flash('No puedes editar este capítulo.', 'danger'); return; }
  editingChapterId = id; render();
}
function cancelEditChapter() { editingChapterId = null; render(); }
async function doUpdateChapter(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const id = Number(f.get('id'));
  const title = String(f.get('title') || '').trim();
  const driveUrl = String(f.get('drive_url') || '').trim();
  const fileId = driveFileIdFromUrl(driveUrl);
  const x = getById('capitulos', id);
  if (!x || !courseCanEdit(getById('cursos', x.curso_id))) { flash('No puedes editar este capítulo.', 'danger'); return false; }
  if (!title) { flash('Escribe el título del capítulo.', 'danger'); return false; }
  if (!fileId) { flash('Pega un enlace válido de Google Drive (drive.google.com/file/d/...).', 'danger'); return false; }
  try { await updateRecord('capitulos', id, { title, description: String(f.get('description') || '').trim(), drive_url: driveUrl, drive_file_id: fileId }); editingChapterId = null; flash('Capítulo actualizado.', 'success'); }
  catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doCreateModule(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const title = String(f.get('title') || '').trim();
  const cursoId = Number(f.get('curso_id'));
  if (!title || !getById('cursos', cursoId)) { flash('Escribe el título del módulo.', 'danger'); return false; }
  try { await appendRecord('modulos', { curso_id: cursoId, title, description: String(f.get('description') || '').trim(), created_at: nowIso() }); flash('Módulo creado.', 'success'); }
  catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doDeleteModule(id) {
  if (!confirm('¿Eliminar este módulo con todos sus capítulos?')) return;
  try {
    for (const x of allRecords('capitulos').filter((c) => String(c.modulo_id) === String(id))) {
      for (const v of allRecords('vistos').filter((vv) => String(vv.capitulo_id) === String(x.id))) await deleteRecord('vistos', v.id);
      await deleteRecord('capitulos', x.id);
    }
    await deleteRecord('modulos', id);
    if (selectedChapterId && !getById('capitulos', selectedChapterId)) selectedChapterId = null;
    flash('Módulo eliminado.', 'info');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
}
async function doCreateChapter(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const title = String(f.get('title') || '').trim();
  const driveUrl = String(f.get('drive_url') || '').trim();
  const fileId = driveFileIdFromUrl(driveUrl);
  if (!title) { flash('Escribe el título del capítulo.', 'danger'); return false; }
  if (!fileId) { flash('Pega un enlace válido de Google Drive (drive.google.com/file/d/...).', 'danger'); return false; }
  try {
    await appendRecord('capitulos', { modulo_id: Number(f.get('modulo_id')), curso_id: Number(f.get('curso_id')), title, description: String(f.get('description') || '').trim(), drive_url: driveUrl, drive_file_id: fileId, created_at: nowIso() });
    flash('Capítulo agregado. El video se reproduce en el reproductor de EMA.', 'success');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doDeleteChapter(id) {
  if (!confirm('¿Eliminar este capítulo?')) return;
  try {
    for (const v of allRecords('vistos').filter((vv) => String(vv.capitulo_id) === String(id))) await deleteRecord('vistos', v.id);
    await deleteRecord('capitulos', id); if (selectedChapterId === id) selectedChapterId = null; flash('Capítulo eliminado.', 'info');
  }
  catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
}
// Perfil del alumno (vista Alumnos) y asignación de cursos. Sin cuenta no se asigna.
function openStudentProfile(id) { profileStudentId = id; render(); }
function closeStudentProfile() { profileStudentId = null; render(); }
function openCourse(id) { selectedCourseId = id ? Number(id) : null; selectedChapterId = null; location.hash = '#/courses'; render(); }
async function doAssignCourse(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const studentId = Number(f.get('student_id'));
  const cursoId = Number(f.get('curso_id'));
  const student = getById('students', studentId);
  const course = getById('cursos', cursoId);
  if (!student || !course) { flash('Elige un curso.', 'danger'); return false; }
  if (!allRecords('users').some((u) => String(u.student_id) === String(studentId))) { flash('Este alumno no tiene cuenta todavía. Crea su acceso primero.', 'danger'); return false; }
  if (allRecords('inscripciones').some((i) => String(i.student_id) === String(studentId) && String(i.curso_id) === String(cursoId))) { flash('Ese curso ya está asignado a este alumno.', 'danger'); return false; }
  try {
    await appendRecord('inscripciones', { student_id: studentId, curso_id: cursoId, created_by: profile ? profile.username : '', created_at: nowIso() });
    flash(`Curso "${course.title}" asignado a ${student.full_name}.`, 'success');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doUnassignCourse(id) {
  if (!confirm('¿Quitar este curso al alumno? Ya no podrá verlo.')) return;
  try { await deleteRecord('inscripciones', id); flash('Curso quitado.', 'info'); }
  catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
}
async function doCreateAdminUser(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const pw = String(f.get('password') || ''), pw2 = String(f.get('confirm_password') || '');
  if (pw.length < 6) { flash('La contraseña debe tener al menos 6 caracteres.', 'danger'); return false; }
  if (pw !== pw2) { flash('Las contraseñas no coinciden. Escríbelas igual en los dos campos.', 'danger'); return false; }
  try {
    await createUserWithProfile({ username: f.get('username'), password: f.get('password'), role: f.get('role') || 'admin', email: f.get('email') });
    flash(`Usuario ${ROLE_LABELS[f.get('role')] || f.get('role')} "${f.get('username')}" creado.`, 'success');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doCreateStudentAccess(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const studentId = f.get('student_id');
  const pw = String(f.get('password') || ''), pw2 = String(f.get('confirm_password') || '');
  if (pw.length < 6) { flash('La contraseña debe tener al menos 6 caracteres.', 'danger'); return false; }
  if (pw !== pw2) { flash('Las contraseñas no coinciden. Escríbelas igual en los dos campos.', 'danger'); return false; }
  try {
    const student = getById('students', studentId);
    if (!student) throw new Error('Alumno no encontrado.');
    if (student.user_id) throw new Error('Ese alumno ya tiene acceso creado.');
    const uname = usernameFromName(student.full_name);
    const { id: uid } = await createUserWithProfile({ username: uname, password: f.get('password'), role: 'student', email: '', studentId });
    await updateRecord('students', studentId, { user_id: uid });
    flash(`Acceso creado para ${student.full_name}. Usuario: ${uname}`, 'success');
  } catch (err) { flash(err.message || fbErrorMessage(err), 'danger'); }
  return false;
}
async function doCreateStudent(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const fullName = String(f.get('full_name') || '').trim();
  if (!fullName) { flash('El nombre es obligatorio.', 'danger'); return false; }
  try {
    const sid = await appendRecord('students', {
      user_id: '', full_name: fullName, phone: '', email: '', birthdate: '',
      parent_name: f.get('parent_name') || '', parent_phone: f.get('parent_phone') || '',
      parent_email: '', notes: '', created_at: nowIso()
    });
    const teacherId = f.get('teacher_id');
    if (teacherId) {
      await appendRecord('teacherStudent', { teacher_id: Number(teacherId), student_id: sid, assigned_at: nowIso() });
      const day = f.get('day_of_week'), start = f.get('start_time'), end = f.get('end_time');
      if (day && start && end) {
        await appendRecord('schedules', {
          teacher_id: Number(teacherId), student_id: sid, group_name: '', day_of_week: day,
          start_time: start, end_time: end, room: '', notes: '', created_at: nowIso()
        });
      }
    }
    if (f.get('create_access')) {
      const pw = String(f.get('access_password') || ''), pw2 = String(f.get('access_confirm') || '');
      if (pw.length < 6) { flash('Alumno creado, pero la contraseña del acceso debe tener al menos 6 caracteres. Créalo en su perfil, picando su nombre en Alumnos.', 'warning'); return false; }
      if (pw !== pw2) { flash('Alumno creado, pero las contraseñas del acceso no coinciden. Créalo en su perfil, picando su nombre en Alumnos.', 'warning'); return false; }
      try {
        const uname = usernameFromName(fullName);
        const { id: uid } = await createUserWithProfile({ username: uname, password: pw, role: 'student', email: '', studentId: sid });
        await updateRecord('students', sid, { user_id: uid });
        flash(`Alumno creado con acceso. Usuario: ${uname}`, 'success');
      } catch (err) { flash('Alumno creado, pero no se pudo crear el acceso: ' + (err.message || fbErrorMessage(err)), 'danger'); }
      return false;
    }
    flash('Alumno creado.', 'success');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
  return false;
}
async function doAssignStudent(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const teacherId = f.get('teacher_id'), studentId = f.get('student_id');
  try {
    const exists = allRecords('teacherStudent').some((r) => String(r.teacher_id) === String(teacherId) && String(r.student_id) === String(studentId));
    if (!exists) {
      await appendRecord('teacherStudent', { teacher_id: Number(teacherId), student_id: Number(studentId), assigned_at: nowIso() });
      const t = getById('teachers', teacherId), s = getById('students', studentId);
      flash(`${s.full_name} asignado a ${t.full_name}.`, 'success');
    } else flash('Ya estaba asignado.', 'info');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
  return false;
}
async function doCreateSchedule(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    await appendRecord('schedules', {
      teacher_id: Number(f.get('teacher_id')), student_id: f.get('student_id') ? Number(f.get('student_id')) : '',
      group_name: f.get('group_name') || '', day_of_week: f.get('day_of_week'), start_time: f.get('start_time'),
      end_time: f.get('end_time'), room: f.get('room') || '', notes: '', created_at: nowIso()
    });
    flash('Horario creado.', 'success');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
  return false;
}
async function doSetPeriod(e) {
  e.preventDefault();
  payPeriod = new FormData(e.target).get('period') || currentPeriod();
  render();
  return false;
}
async function doMarkPayment(studentId, status) {
  try {
    const student = getById('students', studentId);
    if (!student) return;
    const existing = getPayment(studentId, payPeriod);
    if (existing) {
      await updateRecord('payments', existing.id, { status, paid_at: status === 'paid' ? nowIso() : '', confirmed_by: status === 'paid' ? profile.username : '' });
    } else {
      await appendRecord('payments', { student_id: studentId, period: payPeriod, status, declared_at: '', paid_at: status === 'paid' ? nowIso() : '', confirmed_by: status === 'paid' ? profile.username : '', notes: '' });
    }
    flash(`Pago de ${student.full_name} marcado como ${status === 'paid' ? 'pagado' : 'pendiente'}.`, 'success');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
}
async function doDeleteTeacher(teacherId) {
  if (!confirm('¿Eliminar maestro?')) return;
  try {
    const teacher = getById('teachers', teacherId);
    if (teacher && teacher.user_id) await deleteRecord('users', teacher.user_id);
    await deleteRecord('teachers', teacherId);
    flash('Maestro eliminado. Recuerda borrar su cuenta en la consola de Firebase (Authentication).', 'info');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
}
async function doDeleteStudent(studentId) {
  if (!confirm('¿Eliminar alumno?')) return;
  try {
    const student = getById('students', studentId);
    if (student && student.user_id) await deleteRecord('users', student.user_id);
    for (const i of allRecords('inscripciones').filter((x) => String(x.student_id) === String(studentId))) await deleteRecord('inscripciones', i.id);
    await deleteRecord('students', studentId);
    flash('Alumno eliminado.', 'info');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
}
async function doDeleteAdminUser(userId) {
  if (!confirm('¿Eliminar usuario?')) return;
  try {
    const user = getById('users', userId);
    if (!user) return;
    if (String(user.id) === String(profile.id)) { flash('No puedes eliminar tu propio usuario.', 'danger'); return; }
    const teacher = allRecords('teachers').find((t) => String(t.user_id) === String(userId));
    if (teacher) await deleteRecord('teachers', teacher.id);
    const student = allRecords('students').find((s) => String(s.user_id) === String(userId));
    if (student) await deleteRecord('students', student.id);
    await deleteRecord('users', userId);
    flash(`Usuario "${user.username}" eliminado. Recuerda borrar su cuenta en la consola de Firebase (Authentication).`, 'info');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
}
async function doDeleteSchedule(schedId) {
  if (!confirm('¿Eliminar horario?')) return;
  try { await deleteRecord('schedules', schedId); flash('Horario eliminado.', 'info'); } catch (err) { flash(fbErrorMessage(err), 'danger'); }
}
async function doConfirmTrial(trialId, status) {
  try {
    await updateRecord('trialClasses', trialId, { status, confirmed_at: nowIso(), confirmed_by: profile.username });
    flash(status === 'confirmed' ? 'Clase muestra confirmada.' : 'Clase muestra rechazada.', 'success');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
}
async function doDeleteTrial(trialId) {
  if (!confirm('¿Eliminar este registro de clase muestra?')) return;
  try { await deleteRecord('trialClasses', trialId); flash('Registro de clase muestra eliminado.', 'info'); } catch (err) { flash(fbErrorMessage(err), 'danger'); }
}
async function doApproveRequest(reqId) {
  try {
    const req = getById('passwordRequests', reqId);
    if (!req || req.status !== 'pending') { flash('Solicitud no válida.', 'danger'); return; }
    const user = allRecords('users').find((u) => u.username === req.username);
    if (!user) { flash('Usuario no encontrado.', 'danger'); return; }
    if (!user.email || isPlaceholderEmail(user.email)) {
      flash(`No se puede enviar el restablecimiento: ${user.username} no tiene correo real (usa @ema.local). Crea una cuenta nueva con correo real o pídele que use "Cambiar contraseña" con su sesión actual.`, 'warning');
      return;
    }
    await sendPasswordResetEmail(auth, user.email);
    await updateRecord('passwordRequests', reqId, { status: 'approved', resolved_at: nowIso() });
    flash(`Solicitud aprobada. Se envió el correo de restablecimiento a ${user.email}.`, 'success');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
}
async function doRejectRequest(reqId) {
  try {
    await updateRecord('passwordRequests', reqId, { status: 'rejected', resolved_at: nowIso() });
    flash('Solicitud rechazada.', 'info');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
}
// ---------------- Acciones de maestro y alumno ----------------
async function doCreateTrial(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const teacher = teacherByUser(profile.id);
  if (!teacher) { flash('Perfil de maestro no encontrado.', 'danger'); return false; }
  try {
    await appendRecord('trialClasses', {
      teacher_id: teacher.id, prospect_name: 'Clase muestra', phone: '', date: f.get('date'),
      start_time: f.get('start_time'), end_time: '', notes: '', status: 'pending',
      created_at: nowIso(), confirmed_at: '', confirmed_by: ''
    });
    flash('Clase muestra registrada. Queda pendiente de confirmación del director.', 'success');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
  return false;
}
async function doDeclarePayment() {
  const student = studentByUser(profile.id);
  if (!student) { flash('Perfil de alumno no encontrado.', 'danger'); return; }
  const period = currentPeriod();
  try {
    const existing = getPayment(student.id, period);
    if (existing && existing.status === 'paid') { flash('El pago de este mes ya está confirmado por el director.', 'info'); return; }
    if (existing) { flash('Ya registraste tu pago de este mes; espera la confirmación del director.', 'info'); return; }
    await appendRecord('payments', { student_id: student.id, period, status: 'declared', declared_at: nowIso(), paid_at: '', confirmed_by: '', notes: '' });
    flash('Pago registrado. El director lo marcará como pagado.', 'success');
  } catch (err) { flash(fbErrorMessage(err), 'danger'); }
}
async function doUnassign(teacherId, studentId) {
  try { await deleteTeacherStudent(teacherId, studentId); flash('Asignación eliminada.', 'info'); }
  catch (err) { flash(fbErrorMessage(err), 'danger'); }
}

// ---------------- Mapa de vistas y arranque ----------------
const VIEWS = {
  login: () => viewLogin(false), forgot: viewForgot, setup: viewSetup, account: viewAccount,
  director: viewDirector, teachers: viewTeachers, courses: viewCourses, students: viewStudents, schedules: viewSchedules,
  trials: viewTrials, requests: viewRequests, users: viewUsers,
  teacher: viewTeacher, student: viewStudent
};
window.EMA = {
  login: doLogin, forgot: doForgot, setup: doSetup, changePassword: doChangePassword, logout: doLogout,
  createTeacher: doCreateTeacher, editTeacher: startEditTeacher, updateTeacher: doUpdateTeacher, cancelEditTeacher, createSpecialty: doCreateSpecialty, seedSpecialties: doSeedSpecialties, deleteSpecialty: doDeleteSpecialty, createLogro: doCreateLogro, deleteLogro: doDeleteLogro, toggleAvance, createDiploma: doCreateDiploma, deleteDiploma: doDeleteDiploma, createRecital: doCreateRecital, deleteRecital: doDeleteRecital, createAdminUser: doCreateAdminUser, createStudentAccess: doCreateStudentAccess,
  createCourse: doCreateCourse, deleteCourse: doDeleteCourse, selectCourse, selectChapter, createModule: doCreateModule, deleteModule: doDeleteModule, createChapter: doCreateChapter, deleteChapter: doDeleteChapter,
  toggleVisto, videoToggle, videoTime, videoMeta, videoEnded, videoSeek, videoVol, videoFull, videoError, videoDriveFallback,
  editCourse: startEditCourse, cancelEditCourse, updateCourse: doUpdateCourse, editModule: startEditModule, cancelEditModule, updateModule: doUpdateModule, editChapter: startEditChapter, cancelEditChapter, updateChapter: doUpdateChapter,
  assignCourses: openStudentProfile, openStudentProfile, closeStudentProfile, cancelAssignCourses: closeStudentProfile, assignCourse: doAssignCourse, unassignCourse: doUnassignCourse, openCourse,
  createStudent: doCreateStudent, assignStudent: doAssignStudent, createSchedule: doCreateSchedule,
  setPeriod: doSetPeriod, markPayment: doMarkPayment, deleteTeacher: doDeleteTeacher,
  deleteStudent: doDeleteStudent, deleteAdminUser: doDeleteAdminUser, deleteSchedule: doDeleteSchedule,
  confirmTrial: doConfirmTrial, deleteTrial: doDeleteTrial, approveRequest: doApproveRequest,
  rejectRequest: doRejectRequest, createTrial: doCreateTrial,
  declarePayment: doDeclarePayment, unassign: doUnassign
};
$('#navToggle').addEventListener('click', () => $('#mainNav').classList.toggle('show'));
initFirebase();
if (configured) {
  onAuthStateChanged(auth, (user) => {
    fbUser = user;
    if (user) { startDataListener(); refreshProfile(); }
    else { profile = null; dataLoaded = false; data = {}; }
    render();
  });
}
render();
