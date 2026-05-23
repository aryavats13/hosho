import { api } from '../api.js';
import { formatDate, badge, showToast, openModal, closeModal, escHtml, roleName } from '../utils.js';

export async function renderUsers(container, user) {
  if (user.role !== 'contract_manager') {
    container.innerHTML = `<div class="alert alert-error">Access restricted to contract managers.</div>`;
    return;
  }
  container.innerHTML = `<div class="loading-spinner"><div class="spinner"></div></div>`;
  try {
    const { data } = await api.getUsers();
    container.innerHTML = `
      <div class="page-header">
        <h2>Manage Users</h2>
        <button class="btn btn-primary" onclick="openUserForm(null)">+ New User</button>
      </div>
      <div class="card">
        <div class="table-wrapper">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Member Since</th><th>Actions</th></tr></thead>
            <tbody>${data.map(u => `
              <tr>
                <td><strong>${escHtml(u.full_name)}</strong></td>
                <td>${u.email}</td>
                <td><span class="badge badge-info">${roleName(u.role)}</span></td>
                <td>${formatDate(u.created_at)}</td>
                <td>
                  <button class="btn btn-sm btn-secondary" onclick='openUserForm(${JSON.stringify(u).replace(/'/g,"&#39;")})'>Edit</button>
                </td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
      <div class="alert alert-info" style="margin-top:1rem">
        <strong>Demo credentials:</strong> All demo users use password <code>demo123</code>
      </div>`;
  } catch (e) {
    container.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

window.openUserForm = (existing) => {
  const roles = ['contract_manager','sales_rep','legal','finance','account_manager','analyst'];
  openModal(existing ? 'Edit User' : 'New User', `
    <div class="form-group"><label>Full Name *</label><input id="uf-name" type="text" value="${escHtml(existing?.full_name || '')}" placeholder="Full name" /></div>
    ${!existing ? `<div class="form-group"><label>Email *</label><input id="uf-email" type="email" placeholder="email@example.com" /></div>
    <div class="form-group"><label>Password *</label><input id="uf-password" type="password" placeholder="Min 6 characters" /></div>` : ''}
    <div class="form-group"><label>Role *</label>
      <select id="uf-role">${roles.map(r => `<option value="${r}" ${existing?.role === r ? 'selected':''}>${roleName(r)}</option>`).join('')}</select></div>
    <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveUser('${existing?.id || ''}')">
        ${existing ? 'Save Changes' : 'Create User'}</button>
    </div>`);
};

window.saveUser = async (existingId) => {
  const name = document.getElementById('uf-name').value.trim();
  if (!name) return showToast('Name is required', 'error');
  try {
    if (existingId) {
      await api.updateUser(existingId, { full_name: name, role: document.getElementById('uf-role').value });
      showToast('User updated', 'success');
    } else {
      const email = document.getElementById('uf-email').value.trim();
      const password = document.getElementById('uf-password').value;
      if (!email || !password) return showToast('Email and password are required', 'error');
      await api.createUser({ full_name: name, email, password, role: document.getElementById('uf-role').value });
      showToast('User created', 'success');
    }
    closeModal();
    renderUsers(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};
