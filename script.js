'use strict';

/* ─────────────────────────────────────────────
   API CONFIG
───────────────────────────────────────────── */
const API_BASE = 'http://localhost:3000';
let currentUser = null;

function getAuthHeader() {
  const token = sessionStorage.getItem('authToken');
  return token ? { 'Authorization': `Bearer ${token}` } : {};
}

/* ─────────────────────────────────────────────
   ROUTING
───────────────────────────────────────────── */
const protectedRoutes = ['profile', 'requests'];
const adminRoutes     = ['employees', 'accounts', 'departments'];

function navigateTo(hash) { window.location.hash = hash; }

function handleRouting() {
  let hash = window.location.hash || '#/';
  if (!hash.startsWith('#/')) hash = '#/';
  const route = hash.replace('#/', '').split('/')[0] || 'home';

  if (protectedRoutes.includes(route) && !currentUser) {
    showToast('Please log in to access that page.', 'warning');
    return navigateTo('#/login');
  }
  if (adminRoutes.includes(route) && (!currentUser || currentUser.role !== 'admin')) {
    showToast('Admin access required.', 'danger');
    return navigateTo('#/');
  }

  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const pageId = route === 'home' ? 'home-page' : `${route}-page`;
  const target = document.getElementById(pageId);
  if (target) { target.classList.add('active'); onPageEnter(route); }
  else { document.getElementById('home-page').classList.add('active'); }
}

function onPageEnter(route) {
  switch (route) {
    case 'verify-email':  renderVerifyEmail();      break;
    case 'profile':       renderProfile();           break;
    case 'employees':     renderEmployeesTable();    break;
    case 'departments':   renderDepartmentsTable();  break;
    case 'accounts':      renderAccountsList();      break;
    case 'requests':      renderRequestsTable();     break;
  }
}

/* ─────────────────────────────────────────────
   AUTH STATE
───────────────────────────────────────────── */
function setAuthState(isAuth, user = null) {
  currentUser = user;
  const body = document.body;
  if (isAuth && user) {
    body.classList.remove('not-authenticated');
    body.classList.add('authenticated');
    if (user.role === 'admin') body.classList.add('is-admin');
    else body.classList.remove('is-admin');
    const el = document.getElementById('nav-username');
    if (el) el.textContent = user.role === 'admin' ? 'Admin' : (user.firstName || user.email || 'User');
  } else {
    body.classList.remove('authenticated', 'is-admin');
    body.classList.add('not-authenticated');
  }
}

/* ─────────────────────────────────────────────
   REGISTER
───────────────────────────────────────────── */
async function handleRegister(e) {
  e.preventDefault();
  const form = document.getElementById('register-form');
  const err  = document.getElementById('register-error');
  hideError(err);
  form.querySelectorAll('.is-invalid').forEach(el => el.classList.remove('is-invalid'));

  const firstName = document.getElementById('reg-fname').value.trim();
  const lastName  = document.getElementById('reg-lname').value.trim();
  const email     = document.getElementById('reg-email').value.trim().toLowerCase();
  const password  = document.getElementById('reg-password').value;

  let valid = true;
  if (!firstName) { document.getElementById('reg-fname').classList.add('is-invalid'); valid = false; }
  if (!lastName)  { document.getElementById('reg-lname').classList.add('is-invalid'); valid = false; }
  if (!email)     { document.getElementById('reg-email').classList.add('is-invalid');  valid = false; }
  if (password.length < 6) { document.getElementById('reg-password').classList.add('is-invalid'); valid = false; }
  if (!valid) return;

  try {
    const res = await fetch(`${API_BASE}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firstName, lastName, email, password })
    });
    const data = await res.json();
    if (!res.ok) return showError(err, data.error || 'Registration failed.');
    sessionStorage.setItem('unverified_email', email);
    form.reset();
    navigateTo('#/verify-email');
    setTimeout(() => renderVerifyEmail(), 50);
  } catch {
    showError(err, 'Network error. Is the backend running?');
  }
}

/* ─────────────────────────────────────────────
   VERIFY EMAIL
───────────────────────────────────────────── */
function renderVerifyEmail() {
  const email = sessionStorage.getItem('unverified_email') || '';
  const el = document.getElementById('verify-email-display');
  if (el) el.textContent = email || '(unknown email)';
}

async function handleSimulateVerify() {
  const email = sessionStorage.getItem('unverified_email');
  if (!email) { showToast('No pending verification found.', 'danger'); return navigateTo('#/register'); }
  try {
    const res = await fetch(`${API_BASE}/api/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'Verification failed.', 'danger');
    sessionStorage.removeItem('unverified_email');
    showToast('Email verified! You can now log in.', 'success');
    navigateTo('#/login');
  } catch {
    showToast('Network error. Is the backend running?', 'danger');
  }
}

/* ─────────────────────────────────────────────
   LOGIN
───────────────────────────────────────────── */
async function handleLogin(e) {
  e.preventDefault();
  const err = document.getElementById('login-error');
  hideError(err);
  const email    = document.getElementById('login-email').value.trim().toLowerCase();
  const password = document.getElementById('login-password').value;
  try {
    const res = await fetch(`${API_BASE}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) return showError(err, data.error || 'Login failed.');
    sessionStorage.setItem('authToken', data.token);
    setAuthState(true, data.user);
    showToast(`Welcome back, ${data.user.firstName}!`, 'success');
    navigateTo('#/profile');
  } catch {
    showError(err, 'Network error. Is the backend running?');
  }
}

/* ─────────────────────────────────────────────
   LOGOUT
───────────────────────────────────────────── */
function handleLogout(e) {
  e.preventDefault();
  sessionStorage.removeItem('authToken');
  setAuthState(false);
  navigateTo('#/');
}

/* ─────────────────────────────────────────────
   RESTORE SESSION
───────────────────────────────────────────── */
async function restoreSession() {
  const token = sessionStorage.getItem('authToken');
  if (!token) return;
  try {
    const res = await fetch(`${API_BASE}/api/profile`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) { sessionStorage.removeItem('authToken'); return; }
    const data = await res.json();
    setAuthState(true, data.user);
  } catch {
    sessionStorage.removeItem('authToken');
  }
}

/* ─────────────────────────────────────────────
   PROFILE
───────────────────────────────────────────── */
function renderProfile() {
  if (!currentUser) return;
  const u = currentUser;
  const fullName = ((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.email;
  document.getElementById('profile-name').textContent     = fullName;
  document.getElementById('profile-email').textContent    = u.email;
  document.getElementById('profile-role').textContent     = capitalize(u.role);
  document.getElementById('profile-verified').textContent = u.verified ? 'Yes ✅' : 'No ❌';
  const editPanel = document.getElementById('profile-edit-panel');
  const viewCard  = document.getElementById('profile-view');
  if (editPanel) editPanel.classList.add('d-none');
  if (viewCard)  viewCard.classList.remove('d-none');
}

function showEditProfileForm() {
  if (!currentUser) return;
  document.getElementById('edit-fname').value    = currentUser.firstName || '';
  document.getElementById('edit-lname').value    = currentUser.lastName  || '';
  document.getElementById('edit-email').value    = currentUser.email;
  document.getElementById('edit-password').value = '';
  hideError(document.getElementById('edit-profile-error'));
  hideError(document.getElementById('edit-profile-success'));
  document.getElementById('profile-edit-panel').classList.remove('d-none');
  document.getElementById('profile-edit-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function hideEditProfileForm() {
  document.getElementById('profile-edit-panel').classList.add('d-none');
}

async function handleEditProfileForm(e) {
  e.preventDefault();
  const errEl = document.getElementById('edit-profile-error');
  const sucEl = document.getElementById('edit-profile-success');
  hideError(errEl); hideError(sucEl);

  const firstName = document.getElementById('edit-fname').value.trim();
  const lastName  = document.getElementById('edit-lname').value.trim();
  const email     = document.getElementById('edit-email').value.trim().toLowerCase();
  const password  = document.getElementById('edit-password').value;

  if (!firstName || !lastName) return showError(errEl, 'First and last name are required.');
  if (!email) return showError(errEl, 'Email is required.');
  if (password && password.length < 6) return showError(errEl, 'Password must be at least 6 characters.');

  try {
    const res = await fetch(`${API_BASE}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ firstName, lastName, email, password: password || undefined })
    });
    const data = await res.json();
    if (!res.ok) return showError(errEl, data.error || 'Update failed.');
    currentUser = data.user;
    document.getElementById('nav-username').textContent = currentUser.role === 'admin' ? 'Admin' : currentUser.firstName;
    sucEl.textContent = 'Profile updated successfully!';
    sucEl.classList.remove('d-none');
    setTimeout(() => { hideEditProfileForm(); renderProfile(); }, 1500);
    showToast('Profile updated!', 'success');
  } catch {
    showError(errEl, 'Network error. Is the backend running?');
  }
}

/* ─────────────────────────────────────────────
   ACCOUNTS
───────────────────────────────────────────── */
async function renderAccountsList() {
  const tbody = document.getElementById('accounts-tbody');
  const empty = document.getElementById('accounts-empty');
  tbody.innerHTML = '';
  try {
    const res = await fetch(`${API_BASE}/api/accounts`, { headers: getAuthHeader() });
    const accounts = await res.json();
    if (!accounts.length) { empty.classList.remove('d-none'); return; }
    empty.classList.add('d-none');
    accounts.forEach(acc => {
      const isSelf = currentUser && currentUser.email === acc.email;
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${esc(acc.firstName)} ${esc(acc.lastName)}</td>
        <td>${esc(acc.email)}</td>
        <td>${capitalize(acc.role)}</td>
        <td>${acc.verified ? '✅' : '❌'}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary me-1" onclick="editAccount('${esc(acc.email)}')">Edit</button>
          <button class="btn btn-sm btn-outline-secondary me-1" onclick="resetPassword('${esc(acc.email)}')">Reset Password</button>
          <button class="btn btn-sm btn-outline-danger" onclick="deleteAccount('${esc(acc.email)}')" ${isSelf ? 'disabled' : ''}>Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  } catch { showToast('Failed to load accounts.', 'danger'); }
}

async function editAccount(email) {
  try {
    const res = await fetch(`${API_BASE}/api/accounts`, { headers: getAuthHeader() });
    const accounts = await res.json();
    const acc = accounts.find(a => a.email === email);
    if (!acc) return;
    showAccountForm();
    document.getElementById('account-form-title').textContent = 'Edit Account';
    document.getElementById('acc-edit-email').value = acc.email;
    document.getElementById('acc-fname').value      = acc.firstName;
    document.getElementById('acc-lname').value      = acc.lastName;
    document.getElementById('acc-email').value      = acc.email;
    document.getElementById('acc-password').value   = '';
    setSelectedRole(acc.role);
    document.getElementById('acc-verified').checked = acc.verified;
  } catch { showToast('Failed to load account.', 'danger'); }
}

async function resetPassword(email) {
  const newPw = window.prompt('Enter new password (min 6 characters):');
  if (newPw === null) return;
  if (newPw.length < 6) return showToast('Password must be at least 6 characters.', 'danger');
  try {
    const res = await fetch(`${API_BASE}/api/accounts/${encodeURIComponent(email)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ password: newPw })
    });
    if (!res.ok) throw new Error();
    showToast('Password reset successfully.', 'success');
  } catch { showToast('Failed to reset password.', 'danger'); }
}

async function deleteAccount(email) {
  if (currentUser && currentUser.email === email) return showToast('You cannot delete your own account.', 'danger');
  if (!confirm(`Delete account for ${email}?`)) return;
  try {
    const res = await fetch(`${API_BASE}/api/accounts/${encodeURIComponent(email)}`, {
      method: 'DELETE', headers: getAuthHeader()
    });
    if (!res.ok) throw new Error();
    renderAccountsList();
    showToast('Account deleted.', 'success');
  } catch { showToast('Failed to delete account.', 'danger'); }
}

async function handleAccountForm(e) {
  e.preventDefault();
  const err       = document.getElementById('account-form-error');
  const editEmail = document.getElementById('acc-edit-email').value;
  const firstName = document.getElementById('acc-fname').value.trim();
  const lastName  = document.getElementById('acc-lname').value.trim();
  const email     = document.getElementById('acc-email').value.trim().toLowerCase();
  const password  = document.getElementById('acc-password').value;
  const role      = getSelectedRole();
  const verified  = document.getElementById('acc-verified').checked;
  hideError(err);
  if (!firstName || !lastName || !email) return showError(err, 'First name, last name, and email are required.');
  try {
    let res;
    if (editEmail) {
      res = await fetch(`${API_BASE}/api/accounts/${encodeURIComponent(editEmail)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ firstName, lastName, email, password: password || undefined, role, verified })
      });
    } else {
      if (!password || password.length < 6) return showError(err, 'Password must be at least 6 characters.');
      res = await fetch(`${API_BASE}/api/accounts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ firstName, lastName, email, password, role, verified })
      });
    }
    const data = await res.json();
    if (!res.ok) return showError(err, data.error || 'Failed to save account.');
    showToast(editEmail ? 'Account updated.' : 'Account created.', 'success');
    hideAccountForm();
    renderAccountsList();
  } catch { showError(err, 'Network error. Is the backend running?'); }
}

function getSelectedRole() {
  const radios = document.querySelectorAll('input[name="acc-role-radio"]');
  for (const r of radios) { if (r.checked) return r.value; }
  return 'user';
}

function setSelectedRole(role) {
  const radios = document.querySelectorAll('input[name="acc-role-radio"]');
  radios.forEach(r => { r.checked = r.value === role; });
}

function showAccountForm() {
  const panel = document.getElementById('account-form-panel');
  panel.classList.remove('d-none');
  document.getElementById('account-form').reset();
  document.getElementById('acc-edit-email').value = '';
  document.getElementById('account-form-title').textContent = 'Add/Edit Account';
  setSelectedRole('user');
  hideError(document.getElementById('account-form-error'));
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function hideAccountForm() {
  document.getElementById('account-form-panel').classList.add('d-none');
}

/* ─────────────────────────────────────────────
   DEPARTMENTS
───────────────────────────────────────────── */
async function renderDepartmentsTable() {
  const tbody = document.getElementById('departments-tbody');
  const empty = document.getElementById('departments-empty');
  tbody.innerHTML = '';
  try {
    const res   = await fetch(`${API_BASE}/api/departments`, { headers: getAuthHeader() });
    const depts = await res.json();
    if (!depts.length) { empty.classList.remove('d-none'); return; }
    empty.classList.add('d-none');
    depts.forEach(dept => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${esc(dept.name)}</td>
        <td>${esc(dept.description || '—')}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary me-1" onclick="editDept('${esc(dept.id)}')">Edit</button>
          <button class="btn btn-sm btn-outline-danger" onclick="deleteDept('${esc(dept.id)}')">Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  } catch { showToast('Failed to load departments.', 'danger'); }
}

async function editDept(id) {
  try {
    const res   = await fetch(`${API_BASE}/api/departments`, { headers: getAuthHeader() });
    const depts = await res.json();
    const dept  = depts.find(d => d.id === id);
    if (!dept) return;
    showDeptForm();
    document.getElementById('dept-form-title').textContent = 'Edit Department';
    document.getElementById('dept-edit-id').value = dept.id;
    document.getElementById('dept-name').value    = dept.name;
    document.getElementById('dept-desc').value    = dept.description || '';
  } catch { showToast('Failed to load department.', 'danger'); }
}

async function deleteDept(id) {
  if (!confirm('Delete this department?')) return;
  try {
    const res = await fetch(`${API_BASE}/api/departments/${id}`, { method: 'DELETE', headers: getAuthHeader() });
    if (!res.ok) throw new Error();
    renderDepartmentsTable();
    showToast('Department deleted.', 'success');
  } catch { showToast('Failed to delete department.', 'danger'); }
}

async function handleDeptForm(e) {
  e.preventDefault();
  const err    = document.getElementById('dept-form-error');
  const editId = document.getElementById('dept-edit-id').value;
  const name   = document.getElementById('dept-name').value.trim();
  const desc   = document.getElementById('dept-desc').value.trim();
  hideError(err);
  if (!name) return showError(err, 'Department name is required.');
  try {
    const res = editId
      ? await fetch(`${API_BASE}/api/departments/${editId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
          body: JSON.stringify({ name, description: desc })
        })
      : await fetch(`${API_BASE}/api/departments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
          body: JSON.stringify({ name, description: desc })
        });
    const data = await res.json();
    if (!res.ok) return showError(err, data.error || 'Failed to save.');
    showToast(editId ? 'Department updated.' : 'Department added.', 'success');
    hideDeptForm();
    renderDepartmentsTable();
  } catch { showError(err, 'Network error. Is the backend running?'); }
}

function showDeptForm() {
  const panel = document.getElementById('dept-form-panel');
  panel.classList.remove('d-none');
  document.getElementById('dept-form').reset();
  document.getElementById('dept-edit-id').value = '';
  document.getElementById('dept-form-title').textContent = 'Add Department';
  hideError(document.getElementById('dept-form-error'));
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function hideDeptForm() {
  document.getElementById('dept-form-panel').classList.add('d-none');
}

/* ─────────────────────────────────────────────
   EMPLOYEES
───────────────────────────────────────────── */
async function renderEmployeesTable() {
  const tbody = document.getElementById('employees-tbody');
  const empty = document.getElementById('employees-empty');
  tbody.innerHTML = '';
  try {
    const [empRes, deptRes, accRes] = await Promise.all([
      fetch(`${API_BASE}/api/employees`,   { headers: getAuthHeader() }),
      fetch(`${API_BASE}/api/departments`, { headers: getAuthHeader() }),
      fetch(`${API_BASE}/api/accounts`,    { headers: getAuthHeader() }),
    ]);
    const employees   = await empRes.json();
    const departments = await deptRes.json();
    const accounts    = await accRes.json();
    populateDeptDropdownFromData(departments, 'emp-dept');
    if (!employees.length) { empty.classList.remove('d-none'); return; }
    empty.classList.add('d-none');
    employees.forEach(emp => {
      const dept = departments.find(d => d.id === emp.deptId);
      const acc  = accounts.find(a => a.email === emp.email);
      const name = acc ? `${esc(acc.firstName)} ${esc(acc.lastName)}` : '—';
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${esc(emp.employeeId)}</td>
        <td>${name}</td>
        <td>${esc(emp.position)}</td>
        <td>${dept ? esc(dept.name) : '—'}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary me-1" onclick="editEmployee('${esc(emp.employeeId)}')">Edit</button>
          <button class="btn btn-sm btn-outline-danger" onclick="deleteEmployee('${esc(emp.employeeId)}')">Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  } catch { showToast('Failed to load employees.', 'danger'); }
}

async function editEmployee(employeeId) {
  try {
    const res  = await fetch(`${API_BASE}/api/employees`, { headers: getAuthHeader() });
    const emps = await res.json();
    const emp  = emps.find(e => e.employeeId === employeeId);
    if (!emp) return;
    showEmployeeForm();
    document.getElementById('employee-form-title').textContent = 'Edit Employee';
    document.getElementById('emp-edit-id').value   = emp.employeeId;
    document.getElementById('emp-id').value        = emp.employeeId;
    document.getElementById('emp-email').value     = emp.email;
    document.getElementById('emp-position').value  = emp.position;
    document.getElementById('emp-dept').value      = emp.deptId;
    document.getElementById('emp-hire-date').value = emp.hireDate || '';
  } catch { showToast('Failed to load employee.', 'danger'); }
}

async function deleteEmployee(employeeId) {
  if (!confirm('Delete this employee record?')) return;
  try {
    const res = await fetch(`${API_BASE}/api/employees/${encodeURIComponent(employeeId)}`, {
      method: 'DELETE', headers: getAuthHeader()
    });
    if (!res.ok) throw new Error();
    renderEmployeesTable();
    showToast('Employee deleted.', 'success');
  } catch { showToast('Failed to delete employee.', 'danger'); }
}

async function handleEmployeeForm(e) {
  e.preventDefault();
  const err        = document.getElementById('employee-form-error');
  const editId     = document.getElementById('emp-edit-id').value;
  const employeeId = document.getElementById('emp-id').value.trim();
  const email      = document.getElementById('emp-email').value.trim().toLowerCase();
  const position   = document.getElementById('emp-position').value.trim();
  const deptId     = document.getElementById('emp-dept').value;
  const hireDate   = document.getElementById('emp-hire-date').value;
  hideError(err);
  if (!employeeId || !email || !position || !deptId)
    return showError(err, 'Employee ID, email, position, and department are required.');
  try {
    const res = editId
      ? await fetch(`${API_BASE}/api/employees/${encodeURIComponent(editId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
          body: JSON.stringify({ employeeId, email, position, deptId, hireDate })
        })
      : await fetch(`${API_BASE}/api/employees`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
          body: JSON.stringify({ employeeId, email, position, deptId, hireDate })
        });
    const data = await res.json();
    if (!res.ok) return showError(err, data.error || 'Failed to save employee.');
    showToast(editId ? 'Employee updated.' : 'Employee added.', 'success');
    hideEmployeeForm();
    renderEmployeesTable();
  } catch { showError(err, 'Network error. Is the backend running?'); }
}

async function showEmployeeForm() {
  const panel = document.getElementById('employee-form-panel');
  panel.classList.remove('d-none');
  document.getElementById('employee-form').reset();
  document.getElementById('emp-edit-id').value = '';
  document.getElementById('employee-form-title').textContent = 'Add Employee';
  hideError(document.getElementById('employee-form-error'));
  try {
    const res   = await fetch(`${API_BASE}/api/departments`, { headers: getAuthHeader() });
    const depts = await res.json();
    populateDeptDropdownFromData(depts, 'emp-dept');
  } catch {}
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function hideEmployeeForm() {
  document.getElementById('employee-form-panel').classList.add('d-none');
}

function populateDeptDropdownFromData(depts, selectId) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const current = sel.value;
  sel.innerHTML = '<option value="">— Select —</option>';
  depts.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d.id; opt.textContent = d.name;
    if (d.id === current) opt.selected = true;
    sel.appendChild(opt);
  });
}

/* ─────────────────────────────────────────────
   REQUESTS
───────────────────────────────────────────── */
async function renderRequestsTable() {
  const tbody = document.getElementById('requests-tbody');
  const empty = document.getElementById('requests-empty');
  const table = document.querySelector('#requests-page .table-responsive');
  tbody.innerHTML = '';
  if (!currentUser) return;
  try {
    const res  = await fetch(`${API_BASE}/api/requests`, { headers: getAuthHeader() });
    const reqs = await res.json();
    if (!reqs.length) {
      empty.classList.remove('d-none');
      if (table) table.classList.add('d-none');
      return;
    }
    empty.classList.add('d-none');
    if (table) table.classList.remove('d-none');
    reqs.forEach(req => {
      const badgeClass = { 'Pending': 'bg-warning text-dark', 'Approved': 'bg-success', 'Rejected': 'bg-danger' }[req.status] || 'bg-secondary';
      const itemsSummary = req.items.map(it => `${esc(it.name)} x${it.qty}`).join(', ');
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${esc(req.type)}</td>
        <td style="max-width:260px;white-space:normal;font-size:.85rem">${itemsSummary}</td>
        <td>${esc(req.date)}</td>
        <td><span class="badge ${badgeClass}">${esc(req.status)}</span></td>
      `;
      tbody.appendChild(tr);
    });
  } catch { showToast('Failed to load requests.', 'danger'); }
}

let requestItemCount = 0;

function addRequestItem() {
  requestItemCount++;
  const container = document.getElementById('req-items-container');
  const div = document.createElement('div');
  div.className = 'req-item-row';
  div.dataset.itemId = requestItemCount;
  div.innerHTML = `
    <input type="text" class="form-control form-control-sm item-name" placeholder="Item name" />
    <input type="number" class="form-control form-control-sm req-qty item-qty" placeholder="Qty" min="1" value="1" />
    <button type="button" class="btn btn-sm btn-outline-danger" onclick="removeRequestItem(${requestItemCount})">x</button>
  `;
  container.appendChild(div);
}

function removeRequestItem(id) {
  const el = document.querySelector(`[data-item-id="${id}"]`);
  if (el) el.remove();
}

function openRequestModal() {
  document.getElementById('req-items-container').innerHTML = '';
  requestItemCount = 0;
  hideError(document.getElementById('request-form-error'));
  document.getElementById('req-type').value = '';
  addRequestItem();
  new bootstrap.Modal(document.getElementById('requestModal')).show();
}

async function handleSubmitRequest() {
  const err  = document.getElementById('request-form-error');
  const type = document.getElementById('req-type').value;
  hideError(err);
  if (!type) return showError(err, 'Please select a request type.');
  const rows = document.querySelectorAll('#req-items-container .req-item-row');
  if (!rows.length) return showError(err, 'Please add at least one item.');
  const items = [];
  let valid = true;
  rows.forEach(row => {
    const name = row.querySelector('.item-name').value.trim();
    const qty  = parseInt(row.querySelector('.item-qty').value) || 1;
    if (!name) valid = false;
    else items.push({ name, qty });
  });
  if (!valid || !items.length) return showError(err, 'Please fill in all item names.');
  try {
    const res = await fetch(`${API_BASE}/api/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ type, items })
    });
    const data = await res.json();
    if (!res.ok) return showError(err, data.error || 'Failed to submit request.');
    const modal = bootstrap.Modal.getInstance(document.getElementById('requestModal'));
    if (modal) modal.hide();
    showToast('Request submitted!', 'success');
    renderRequestsTable();
  } catch { showError(err, 'Network error. Is the backend running?'); }
}

/* ─────────────────────────────────────────────
   TOASTS
───────────────────────────────────────────── */
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const id = `toast-${Date.now()}`;
  const bgMap = { success: 'text-bg-success', danger: 'text-bg-danger', warning: 'text-bg-warning', info: 'text-bg-info' };
  const el = document.createElement('div');
  el.id = id;
  el.className = `toast align-items-center ${bgMap[type] || bgMap.info} border-0 show`;
  el.setAttribute('role', 'alert');
  el.innerHTML = `
    <div class="d-flex">
      <div class="toast-body">${esc(message)}</div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" onclick="document.getElementById('${id}').remove()"></button>
    </div>
  `;
  container.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.remove(); }, 4000);
}

/* ─────────────────────────────────────────────
   HELPERS
───────────────────────────────────────────── */
function showError(el, msg) { if (!el) return; el.textContent = msg; el.classList.remove('d-none'); }
function hideError(el)      { if (!el) return; el.textContent = ''; el.classList.add('d-none'); }
function capitalize(str)    { return str ? str.charAt(0).toUpperCase() + str.slice(1) : ''; }
function esc(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ─────────────────────────────────────────────
   INIT
───────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', async () => {
  await restoreSession();

  window.addEventListener('hashchange', handleRouting);
  if (!window.location.hash || window.location.hash === '#') window.location.hash = '#/';
  handleRouting();

  document.getElementById('register-form')?.addEventListener('submit', handleRegister);
  document.getElementById('login-form')?.addEventListener('submit', handleLogin);
  document.getElementById('logout-btn')?.addEventListener('click', handleLogout);
  document.getElementById('simulate-verify-btn')?.addEventListener('click', handleSimulateVerify);

  document.getElementById('show-edit-profile-btn')?.addEventListener('click', showEditProfileForm);
  document.getElementById('cancel-edit-profile-btn')?.addEventListener('click', hideEditProfileForm);
  document.getElementById('edit-profile-form')?.addEventListener('submit', handleEditProfileForm);

  document.getElementById('account-form')?.addEventListener('submit', handleAccountForm);
  document.getElementById('add-account-btn')?.addEventListener('click', showAccountForm);
  document.getElementById('cancel-account-btn')?.addEventListener('click', hideAccountForm);

  document.getElementById('dept-form')?.addEventListener('submit', handleDeptForm);
  document.getElementById('add-dept-btn')?.addEventListener('click', showDeptForm);
  document.getElementById('cancel-dept-btn')?.addEventListener('click', hideDeptForm);

  document.getElementById('employee-form')?.addEventListener('submit', handleEmployeeForm);
  document.getElementById('add-employee-btn')?.addEventListener('click', showEmployeeForm);
  document.getElementById('cancel-employee-btn')?.addEventListener('click', hideEmployeeForm);

  document.getElementById('new-request-btn')?.addEventListener('click', openRequestModal);
  document.getElementById('create-one-btn')?.addEventListener('click', openRequestModal);
  document.getElementById('add-item-btn')?.addEventListener('click', addRequestItem);
  document.getElementById('submit-request-btn')?.addEventListener('click', handleSubmitRequest);

  document.addEventListener('input', e => e.target.classList.remove('is-invalid'));
});