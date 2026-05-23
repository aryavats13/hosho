import { api } from '../api.js';
import { formatDate, badge, showToast, openModal, closeModal, escHtml } from '../utils.js';

export async function renderTemplates(container, user) {
  container.innerHTML = `<div class="loading-spinner"><div class="spinner"></div></div>`;
  try {
    const { data } = await api.getTemplates();
    const canCreate = ['contract_manager', 'legal', 'sales_rep'].includes(user.role);
    container.innerHTML = `
      <div class="page-header">
        <h2>Contract Templates</h2>
        ${canCreate ? `<button class="btn btn-primary" onclick="openTemplateForm(null)">+ New Template</button>` : ''}
      </div>
      <div class="card">
        <div class="table-wrapper">
          <table>
            <thead><tr><th>Name</th><th>Type</th><th>Status</th><th>Created By</th><th>Approved By</th><th>Updated</th><th>Actions</th></tr></thead>
            <tbody>${data.map(t => `
              <tr>
                <td><strong>${escHtml(t.name)}</strong>${t.description ? `<br><small style="color:#64748B">${escHtml(t.description)}</small>` : ''}</td>
                <td><span class="badge badge-info">${t.type}</span></td>
                <td>${t.is_approved ? badge('approved') : badge('draft')}</td>
                <td>${t.created_by_name || '—'}</td>
                <td>${t.approved_by_name || '—'}</td>
                <td>${formatDate(t.updated_at)}</td>
                <td>
                  <div class="table-actions">
                    <button class="btn btn-sm btn-outline" onclick="viewTemplate('${t.id}')">View</button>
                    ${canCreate ? `<button class="btn btn-sm btn-secondary" onclick="openTemplateForm(${JSON.stringify(t).replace(/"/g,'&quot;')})">Edit</button>` : ''}
                    ${(user.role === 'legal' || user.role === 'contract_manager') && !t.is_approved
                      ? `<button class="btn btn-sm btn-success" onclick="approveTemplate('${t.id}')">Approve</button>` : ''}
                  </div>
                </td>
              </tr>`).join('') || '<tr><td colspan="7"><div class="empty-state"><p>No templates yet</p></div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;
  } catch (e) {
    container.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

window.viewTemplate = async (id) => {
  const { data: t } = await api.getTemplate(id);
  openModal(t.name, `
    <div class="detail-grid" style="margin-bottom:1rem">
      <div class="detail-item"><div class="detail-label">Type</div><div class="detail-value">${t.type}</div></div>
      <div class="detail-item"><div class="detail-label">Status</div><div class="detail-value">${t.is_approved ? badge('approved') : badge('draft')}</div></div>
      <div class="detail-item"><div class="detail-label">Created By</div><div class="detail-value">${t.created_by_name || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Approved By</div><div class="detail-value">${t.approved_by_name || '—'}</div></div>
    </div>
    ${t.description ? `<p style="color:#64748B;margin-bottom:.75rem">${escHtml(t.description)}</p>` : ''}
    <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:1rem;font-size:.85rem;white-space:pre-wrap;max-height:300px;overflow-y:auto">${escHtml(t.content || 'No content')}</div>
  `, { large: true });
};

window.openTemplateForm = (existing) => {
  const isEdit = !!existing;
  const types = ['Service','NDA','License','Support','MSA','SLA','Consulting','Other'];
  openModal(isEdit ? 'Edit Template' : 'New Template', `
    <div class="form-group"><label>Name *</label><input id="tf-name" type="text" value="${escHtml(existing?.name || '')}" placeholder="Template name" /></div>
    <div class="form-row">
      <div class="form-group"><label>Type *</label>
        <select id="tf-type">${types.map(t => `<option value="${t}" ${existing?.type === t ? 'selected':''}>${t}</option>`).join('')}</select></div>
    </div>
    <div class="form-group"><label>Description</label><input id="tf-desc" type="text" value="${escHtml(existing?.description || '')}" placeholder="Brief description" /></div>
    <div class="form-group"><label>Template Content</label><textarea id="tf-content" rows="10" placeholder="Enter contract template text…">${escHtml(existing?.content || '')}</textarea></div>
    <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveTemplate('${existing?.id || ''}')">
        ${isEdit ? 'Save Changes' : 'Create Template'}</button>
    </div>
  `, { large: true });
};

window.saveTemplate = async (existingId) => {
  const name = document.getElementById('tf-name').value.trim();
  if (!name) return showToast('Name is required', 'error');
  const data = {
    name,
    type: document.getElementById('tf-type').value,
    description: document.getElementById('tf-desc').value || null,
    content: document.getElementById('tf-content').value,
  };
  try {
    if (existingId) {
      await api.updateTemplate(existingId, data);
      showToast('Template updated', 'success');
    } else {
      await api.createTemplate(data);
      showToast('Template created', 'success');
    }
    closeModal();
    renderTemplates(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};

window.approveTemplate = async (id) => {
  try {
    await api.approveTemplate(id);
    showToast('Template approved', 'success');
    renderTemplates(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};
