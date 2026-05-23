import { api } from '../api.js';
import { formatDate, showToast, openModal, closeModal, escHtml } from '../utils.js';

export async function renderClauses(container, user) {
  container.innerHTML = `<div class="loading-spinner"><div class="spinner"></div></div>`;
  try {
    const { data } = await api.getClauses();
    const canEdit = ['legal', 'contract_manager'].includes(user.role);
    const categories = [...new Set(data.map(c => c.category))].sort();

    container.innerHTML = `
      <div class="page-header">
        <h2>Clause Library</h2>
        ${canEdit ? `<button class="btn btn-primary" onclick="openClauseForm(null)">+ Add Clause</button>` : ''}
      </div>
      <div class="filter-bar">
        <input type="text" id="clause-search" placeholder="Search clauses…" style="min-width:200px" />
        <select id="cat-filter">
          <option value="">All Categories</option>
          ${categories.map(c => `<option value="${c}">${c}</option>`).join('')}
        </select>
      </div>
      <div id="clauses-grid"></div>`;

    let all = data;
    const render = () => {
      const q = document.getElementById('clause-search').value.toLowerCase();
      const cat = document.getElementById('cat-filter').value;
      const filtered = all.filter(c =>
        (!q || c.name.toLowerCase().includes(q) || c.content.toLowerCase().includes(q)) &&
        (!cat || c.category === cat)
      );
      const grid = document.getElementById('clauses-grid');
      if (!filtered.length) {
        grid.innerHTML = `<div class="empty-state"><p>No clauses found</p></div>`;
        return;
      }
      const bycat = filtered.reduce((acc, c) => { (acc[c.category] = acc[c.category] || []).push(c); return acc; }, {});
      grid.innerHTML = Object.entries(bycat).map(([cat, clauses]) => `
        <div style="margin-bottom:1.25rem">
          <h3 style="font-size:.85rem;font-weight:700;color:#64748B;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.75rem">${cat}</h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:.75rem">
            ${clauses.map(cl => `
              <div class="card">
                <div class="card-body" style="padding:1rem">
                  <div style="display:flex;justify-content:space-between;align-items:start;margin-bottom:.5rem">
                    <strong>${escHtml(cl.name)}</strong>
                    ${canEdit ? `
                    <div class="table-actions">
                      <button class="btn btn-sm btn-secondary" onclick='openClauseForm(${JSON.stringify(cl).replace(/'/g,"&#39;")})'>Edit</button>
                      <button class="btn btn-sm btn-danger" onclick="deleteClause('${cl.id}')">Del</button>
                    </div>` : ''}
                  </div>
                  <p style="font-size:.82rem;color:#64748B;line-height:1.5;margin-bottom:.5rem">${escHtml(cl.content.substring(0,180))}${cl.content.length > 180 ? '…' : ''}</p>
                  <small style="color:#94A3B8">${cl.created_by_name} • ${formatDate(cl.created_at)}</small>
                </div>
              </div>`).join('')}
          </div>
        </div>`).join('');
    };

    document.getElementById('clause-search').addEventListener('input', render);
    document.getElementById('cat-filter').addEventListener('change', render);
    render();
  } catch (e) {
    container.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

window.openClauseForm = (existing) => {
  const cats = ['Liability','Confidentiality','Payment','IP','Termination','Compliance','Other'];
  openModal(existing ? 'Edit Clause' : 'Add Clause', `
    <div class="form-group"><label>Clause Name *</label><input id="claus-name" type="text" value="${escHtml(existing?.name || '')}" placeholder="e.g. Force Majeure" /></div>
    <div class="form-group"><label>Category *</label>
      <select id="claus-cat">${cats.map(c => `<option value="${c}" ${existing?.category === c ? 'selected':''}>${c}</option>`).join('')}</select></div>
    <div class="form-group"><label>Clause Text *</label><textarea id="claus-content" rows="7" placeholder="Enter the full clause text…">${escHtml(existing?.content || '')}</textarea></div>
    <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveClause('${existing?.id || ''}')">
        ${existing ? 'Save Changes' : 'Add Clause'}</button>
    </div>`);
};

window.saveClause = async (existingId) => {
  const name = document.getElementById('claus-name').value.trim();
  const content = document.getElementById('claus-content').value.trim();
  if (!name || !content) return showToast('Name and content are required', 'error');
  const data = { name, content, category: document.getElementById('claus-cat').value };
  try {
    if (existingId) {
      await api.updateClause(existingId, data);
      showToast('Clause updated', 'success');
    } else {
      await api.createClause(data);
      showToast('Clause added', 'success');
    }
    closeModal();
    renderClauses(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};

window.deleteClause = async (id) => {
  if (!confirm('Delete this clause?')) return;
  try {
    await api.deleteClause(id);
    showToast('Clause deleted', 'success');
    renderClauses(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};
